// Shot setup: frozen copy, canonical key, ball roles, and kernel input.
import { deriveAim } from './aim.js'
import { screenAngleToPhi, toKernel } from './mapping.js'
import { speedToV0, spinToTip } from './spin.js'

const BALL_NAMES = ['white', 'yellow', 'red']

const copyPoint = (p) => ({ x: p.x, y: p.y })

/** Builds a plain, frozen deep copy of the shot setup. Never mutates its input. */
export function buildSetup({ cueBall, balls, speed, aim, strike, spin, compensateSquirt = true, stroke = 'follow' }) {
  const ballsCopy = {}
  for (const name of BALL_NAMES) ballsCopy[name] = Object.freeze(copyPoint(balls[name]))
  const setup = {
    cueBall,
    balls: Object.freeze(ballsCopy),
    speed,
    aim: Object.freeze({
      mode: aim.mode,
      angleDeg: aim.angleDeg,
      lineTarget: aim.lineTarget ?? null,
      lineAimDeg: aim.lineAimDeg ?? null,
    }),
    strike,
    spin: Object.freeze({ x: spin.x, y: spin.y }),
    compensateSquirt: compensateSquirt !== false,
    // Not part of setupKey: the stroke acts on the kernel only through the speed.
    stroke: stroke === 'held' ? 'held' : 'follow',
  }
  return Object.freeze(setup)
}

/** True when the line gives the shot a cushion-first aim (auto mode, no target, line angle set). */
function isCushionFirst(aim) {
  return aim.mode !== 'manual' && (aim.lineTarget ?? null) === null && (aim.lineAimDeg ?? null) !== null
}
/** Canonical string of a setup: equal setups give equal keys. */
export function setupKey(setup) {
  const { cueBall, balls, speed, aim, spin } = setup
  // The contact value is ignored in cushion-first mode, so it must not change the key.
  const strike = isCushionFirst(aim) ? 0 : setup.strike
  return JSON.stringify([
    cueBall,
    BALL_NAMES.map((n) => [balls[n].x, balls[n].y]),
    speed,
    [aim.mode, aim.angleDeg, aim.lineTarget ?? null, aim.lineAimDeg ?? null],
    strike,
    [spin.x, spin.y],
    setup.compensateSquirt !== false,
  ])
}

/**
 * Roles of the three balls for a given cue ball. An optional `targetOverride`
 * (an object ball name, not the cue) picks the target; the remaining ball is the other.
 */
export function assignBalls(cueBall, targetOverride = null) {
  const cue = cueBall === 'yellow' ? 'yellow' : 'white'
  const objects = BALL_NAMES.filter((n) => n !== cue)
  const defaultTarget = cue === 'yellow' ? 'white' : 'yellow'
  const target = objects.includes(targetOverride) ? targetOverride : defaultTarget
  const other = objects.find((n) => n !== target)
  return { cue, target, other }
}

/** Setup -> kernel input { balls:[{id,x,y}x3], v0, phi, a, b, compensateSquirt }. Ids: cue 0, target 1, other 2. */
export function buildKernelInput(setup) {
  const lineTarget = setup.aim.mode === 'manual' ? null : (setup.aim.lineTarget ?? null)
  const roles = assignBalls(setup.cueBall, lineTarget)
  const cue = setup.balls[roles.cue]
  const target = setup.balls[roles.target]
  const other = setup.balls[roles.other]
  const angleDeg =
    setup.aim.mode === 'manual'
      ? setup.aim.angleDeg
      : isCushionFirst(setup.aim)
        ? setup.aim.lineAimDeg
        : deriveAim({ cue, target, contact: setup.strike })
  const { a, b } = spinToTip(setup.spin)
  return {
    balls: [
      { id: 0, ...toKernel(cue) },
      { id: 1, ...toKernel(target) },
      { id: 2, ...toKernel(other) },
    ],
    v0: speedToV0(setup.speed),
    phi: screenAngleToPhi(angleDeg),
    a,
    b,
    compensateSquirt: setup.compensateSquirt !== false,
  }
}
