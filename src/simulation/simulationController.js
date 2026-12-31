// Simulation controller: all non-React logic of useSimulation, with an injectable client.
// The hook subscribes to it with useSyncExternalStore.
import { KERNEL_BUILD } from '../vendor/openbilliards/manifest.js'
import { BALL_RADIUS_M, CLOTH_MM, SPEED } from './constants.js'
import { normToMm } from './mapping.js'
import { validateBalls } from './ballsCheck.js'
import { deriveAim, pickTargetFromLine } from './aim.js'
import { buildKernelInput, buildSetup, setupKey, assignBalls } from './setup.js'
import { buildResult } from './sampling.js'
import { createPlaybackStore } from './playback.js'
import { pathToLine } from './simplify.js'
import { applyStroke } from './stroke.js'
import { parseSimulationSection, toSimulationSection } from './serialize.js'
import { MESSAGES } from './messages.js'

const MIN_MOVE_MM = 1
const START_TOLERANCE_MM = 2 * BALL_RADIUS_M * 1000 // a line starts at the cue ball within 2R
/** True when the line has a usable first segment and its first point is within 2R of the cue center. */
function startsAtCue(points, balls, cue) {
  if (!Array.isArray(points) || points.length < 2 || !balls || !balls[cue]) return false
  if (!pickTargetFromLine(points, balls, cue).usable) return false
  const a = normToMm(points[0])
  const c = normToMm(balls[cue])
  return Math.hypot(a.x - c.x, a.y - c.y) <= START_TOLERANCE_MM
}

const DEFAULT_INPUTS = Object.freeze({
  balls: Object.freeze({
    white: { x: 0.25, y: 0.5 },
    yellow: { x: 0.5, y: 0.5 },
    red: { x: 0.75, y: 0.5 },
  }),
  strike: 0,
  spin: Object.freeze({ x: 0, y: 0 }),
})

/** Total length of an interleaved norm path, in mm. */
function pathLengthMm(path) {
  let len = 0
  for (let i = 2; i < path.length; i += 2) {
    len += Math.hypot(
      (path[i] - path[i - 2]) * CLOTH_MM.w,
      (path[i + 1] - path[i - 1]) * CLOTH_MM.h,
    )
  }
  return len
}

function toError(err) {
  return { code: (err && err.code) || 'unknown', message: err && err.message }
}

/**
 * @param {{ client: { run: Function, retry?: Function, subscribe?: Function, getStatus?: Function },
 *           store?: object }} deps
 */
export function createSimulationController({ client, store = createPlaybackStore(), onContactFromLine = null }) {
  let controls = {
    cueBall: 'white',
    speed: SPEED.default,
    stroke: 'follow',
    aim: { mode: 'auto', angleDeg: 0 },
    selectedBall: 'white',
    useLine: true, // Requirement 14.1: on by default for new sessions
    compensateSquirt: true, // Requirement 16: on by default
  }
  let selectedLine = null // normalized points of the selected line/arrow, or null
  let allLines = [] // every line in the diagram (normalized points), oldest first
  let restoredLineTarget = null // saved target, used until a usable line is selected
  let restoredLineAimDeg = null // saved cushion-first angle, used until a usable line is selected
  let inputs = DEFAULT_INPUTS
  let status = 'idle'
  let result = null
  let savedResult = null // judgement shown when the kernel cannot load (restore only)
  let error = null
  let warning = null
  let lastSyncKey = null // (lineTarget, first-segment direction) of the last contact sent to the app
  let runId = 0

  const listeners = new Set()
  let snapshot = null

  /**
   * The line the simulation follows (Requirement 14.2): the selected line when it starts at the
   * cue ball, else the most recently added line that does, else null.
   */
  function lineInUse() {
    const { cueBall } = controls
    if (startsAtCue(selectedLine, inputs.balls, cueBall)) return selectedLine
    for (let i = allLines.length - 1; i >= 0; i--) {
      if (startsAtCue(allLines[i], inputs.balls, cueBall)) return allLines[i]
    }
    return null
  }
  /**
   * What the selected line gives: { usable, target, aimDeg }.
   * All null/false when the option is off or the aim is manual. A restored target
   * (no line selected yet) counts as a target but not as a usable line.
   */
  function currentLine() {
    const { useLine, cueBall, aim } = controls
    const none = { usable: false, target: null, aimDeg: null, lineContact: null }
    if (!useLine || aim.mode === 'manual') return none
    const used = lineInUse()
    const picked = pickTargetFromLine(used, inputs.balls, cueBall)
    if (picked.usable) return { usable: true, target: picked.target, aimDeg: picked.aimDeg, lineContact: picked.lineContact }
    if (used === null && selectedLine === null && restoredLineTarget && restoredLineTarget !== cueBall) {
      return { usable: false, target: restoredLineTarget, aimDeg: null, lineContact: null }
    }
    if (used === null && selectedLine === null && restoredLineAimDeg !== null && !restoredLineTarget) {
      return { usable: true, target: null, aimDeg: restoredLineAimDeg, lineContact: null }
    }
    return none
  }
  /** Current setup. In auto mode the aim angle is the derived one, so the key tracks it. */
  function currentSetup() {
    const { cueBall, speed, aim, compensateSquirt, stroke } = controls
    let angleDeg = aim.angleDeg
    const { target: lineTarget, aimDeg: lineAimDeg, usable } = currentLine()
    const cushionFirst = usable && lineTarget === null && lineAimDeg !== null
    if (aim.mode === 'auto') {
      if (cushionFirst) {
        angleDeg = lineAimDeg
      } else {
        const roles = assignBalls(cueBall, lineTarget)
        const derived = deriveAim({
          cue: inputs.balls[roles.cue],
          target: inputs.balls[roles.target],
          contact: inputs.strike,
        })
        angleDeg = Number.isFinite(derived) ? derived : aim.angleDeg
      }
    }
    return buildSetup({
      cueBall,
      balls: inputs.balls,
      speed,
      aim: { mode: aim.mode, angleDeg, lineTarget, lineAimDeg: cushionFirst ? lineAimDeg : null },
      strike: inputs.strike,
      spin: inputs.spin,
      compensateSquirt,
      stroke,
    })
  }
  function rebuild() {
    const setup = currentSetup()
    const line = currentLine()
    const lineActive = controls.useLine && controls.aim.mode !== 'manual'
    snapshot = Object.freeze({
      ...controls,
      status,
      result,
      savedResult,
      error,
      warning,
      setup,
      lineUsable: line.usable,
      lineTarget: line.target,
      lineAimDeg: line.aimDeg,
      cushionFirst: lineActive && line.usable && line.target === null,
      noLine: lineActive && line.target === null && !line.usable,
      stale: result !== null && result.key !== setupKey(setup),
    })
  }
  /**
   * Sends the line contact to the app once per (lineTarget, line direction) pair.
   * Slider drags and re-renders never repeat it, so a user refinement of the same line stays.
   */
  function syncContactFromLine() {
    const { lineContact, target, aimDeg } = currentLine()
    if (lineContact === null || lineContact === undefined) {
      lastSyncKey = null
      return
    }
    const key = `${target}|${aimDeg}`
    if (key === lastSyncKey) return
    lastSyncKey = key
    if (typeof onContactFromLine === 'function') onContactFromLine(lineContact)
  }
  function emit() {
    syncContactFromLine()
    rebuild()
    for (const l of [...listeners]) l()
  }
  rebuild()

  function setControls(patch) {
    controls = { ...controls, ...patch }
    emit()
  }

  /** Runs the kernel for the current setup. Resolves with the result, or null on failure. */
  async function simulate() {
    const setup = currentSetup()
    const check = validateBalls(setup.balls)
    if (!check.ok) {
      const names = check.balls.map((n) => MESSAGES.ballNames[n].toLowerCase())
      error = { code: check.code, names }
      emit()
      return null
    }
    const id = ++runId
    error = null
    warning = null
    status = 'loading'
    emit()
    const unsubscribe =
      typeof client.subscribe === 'function'
        ? client.subscribe((s) => {
            if (id === runId && (s === 'loading' || s === 'running')) {
              status = s
              emit()
            }
          })
        : null
    try {
      const kernel = await client.run(buildKernelInput(setup))
      if (id !== runId) return null
      const next = buildResult({
        setup,
        kernel,
        version: kernel.version,
        build: KERNEL_BUILD,
      })
      result = next
      savedResult = null
      status = 'idle'
      store.load(next.duration)
      store.dispatch({ type: 'play' })
      emit()
      return next
    } catch (err) {
      if (id !== runId) return null
      // Keep the previous setup and result; diagram balls are never touched.
      error = toError(err)
      status = 'error'
      emit()
      return null
    } finally {
      if (unsubscribe) unsubscribe()
    }
  }

  async function retry() {
    return simulate()
  }

  function clear() {
    runId++
    result = null
    savedResult = null
    error = null
    warning = null
    status = 'idle'
    store.clear()
    emit()
  }

  /** Converts a ball path to a Sketcher line and hands it to `addLine`. Returns the line or null. */
  function convert(ball, addLine) {
    if (!result || !result.paths[ball]) return null
    const path = result.paths[ball]
    if (pathLengthMm(path) < MIN_MOVE_MM) return null
    const points = []
    for (let i = 0; i < path.length; i += 2) points.push({ x: path[i], y: path[i + 1] })
    const line = pathToLine(points, { id: ball })
    if (typeof addLine === 'function') addLine(line)
    return line
  }

  /** Section to save in the diagram file, or null when there is no result. */
  function toSection() {
    if (!result) return null
    // `useLine` travels in aim; `lineAimDeg` is already part of result.setup.aim.
    const setup = { ...result.setup, aim: { ...result.setup.aim, useLine: controls.useLine } }
    return toSimulationSection(setup, result)
  }

  /**
   * Restores saved controls and re-runs the simulation.
   * Returns the parsed setup ({cueBall, speed, aim, strike, spin}) so the caller can apply
   * strike and spin to its own state, or null when there is no valid section.
   */
  async function restore(section, balls) {
    const parsed = parseSimulationSection(section)
    if (parsed.kind === 'none') return null
    if (parsed.kind === 'invalid') {
      warning = MESSAGES.loadWarnings.invalidSection
      emit()
      return null
    }
    const { setup, saved } = parsed
    controls = {
      ...controls,
      cueBall: setup.cueBall,
      stroke: setup.stroke,
      speed: applyStroke(setup.speed, setup.stroke),
      aim: { mode: setup.aim.mode, angleDeg: setup.aim.angleDeg },
      useLine: setup.aim.useLine === true,
      compensateSquirt: setup.compensateSquirt === true,
    }
    selectedLine = null
    restoredLineTarget = setup.aim.lineTarget ?? null
    restoredLineAimDeg = restoredLineTarget === null ? (setup.aim.lineAimDeg ?? null) : null
    inputs = {
      balls: balls ?? inputs.balls,
      strike: setup.strike,
      spin: setup.spin,
    }
    result = null
    savedResult = null
    error = null
    warning = null
    store.clear()
    emit()
    const run = await simulate()
    if (run) {
      if (saved.kernelVersion !== run.kernelVersion || saved.kernelBuild !== run.kernelBuild) {
        warning = MESSAGES.loadWarnings.versionMismatch
        emit()
      }
    } else if (error && (error.code === 'load' || error.code === 'version' || error.code === 'timeout')) {
      savedResult = saved.result
      warning = MESSAGES.loadWarnings.storedOnly
      emit()
    }
    return setup
  }

  return {
    store,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /** Latest diagram data owned by the app: balls, strike, spin. */
    setInputs(next) {
      inputs = { ...inputs, ...next }
      emit()
    },
    setCueBall: (cueBall) => setControls({ cueBall }),
    setSpeed: (speed) => setControls({ speed: applyStroke(speed, controls.stroke) }),
    setStroke: (stroke) => {
      const next = stroke === 'held' ? 'held' : 'follow'
      setControls({ stroke: next, speed: applyStroke(controls.speed, next) })
    },
    setAim: (aim) => setControls({ aim: { ...controls.aim, ...aim } }),
    setCompensateSquirt: (compensateSquirt) => setControls({ compensateSquirt: Boolean(compensateSquirt) }),
    setUseLine(useLine) {
      restoredLineTarget = null
      restoredLineAimDeg = null
      setControls({ useLine: Boolean(useLine) })
    },
    /** Selected line/arrow points (normalized) or null. Ignores repeated identical values. */
    setSelectedLine(points) {
      const next = Array.isArray(points) && points.length > 0 ? points.map((p) => ({ x: p.x, y: p.y })) : null
      if (JSON.stringify(next) === JSON.stringify(selectedLine)) return
      selectedLine = next
      if (next !== null && pickTargetFromLine(next, inputs.balls, controls.cueBall).usable) {
        restoredLineTarget = null
        restoredLineAimDeg = null
      }
      emit()
    },
    /** All lines of the diagram (arrays of normalized points, oldest first). */
    setLines(lines) {
      const next = Array.isArray(lines) ? lines.map((l) => (Array.isArray(l) ? l : l?.points)).filter(Array.isArray).map((pts) => pts.map((p) => ({ x: p.x, y: p.y }))) : []
      if (JSON.stringify(next) === JSON.stringify(allLines)) return
      allLines = next
      emit()
    },
    setSelectedBall: (selectedBall) => setControls({ selectedBall }),
    simulate,
    retry,
    clear,
    convert,
    toSection,
    restore,
  }
}
