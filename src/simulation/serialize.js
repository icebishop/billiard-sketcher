// Save and load the optional `simulation` section of a diagram file.
// The diagram `version` stays '1.0'. Ball positions live in the diagram's `balls` key.
import { strokeRange } from './stroke.js'
const SCHEMA = 1
const STROKE_NAMES = ['follow', 'held']
const REASONS = ['noObjectBall', 'noSecondBall', 'fewCushions']
const BALLS = ['white', 'yellow', 'red']
const SPIN_RADIUS_MAX = 0.8
const TOLERANCE = 1e-9

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi

/** Setup + result -> plain JSON-safe section (no ball positions). */
export function toSimulationSection(setup, result) {
  const j = result.judgement
  return {
    schema: SCHEMA,
    cueBall: setup.cueBall,
    stroke: setup.stroke === 'held' ? 'held' : 'follow',
    speed: setup.speed,
    aim: {
      mode: setup.aim.mode,
      angleDeg: setup.aim.angleDeg,
      useLine: setup.aim.useLine === true,
      lineTarget: setup.aim.lineTarget ?? null,
      lineAimDeg: setup.aim.lineAimDeg ?? null,
    },
    strike: setup.strike,
    spin: { x: setup.spin.x, y: setup.spin.y },
    compensateSquirt: setup.compensateSquirt !== false,
    result: {
      valid: j.valid,
      cushionCount: j.cushionCount,
      duration: result.duration,
      reason: j.reason ?? null,
    },
    kernelVersion: result.kernelVersion,
    kernelBuild: result.kernelBuild,
  }
}

const invalid = (reason) => ({ kind: 'invalid', reason })

/**
 * Parses a section value. Never throws.
 * -> { kind:'none' } | { kind:'ok', setup, saved } | { kind:'invalid', reason }
 * `setup` has no `balls` (they come from the diagram).
 */
export function parseSimulationSection(value) {
  try {
    if (value === undefined || value === null) return { kind: 'none' }
    if (!isObject(value)) return invalid('section is not an object')
    if (value.schema !== SCHEMA) return invalid('unknown schema')
    if (value.cueBall !== 'white' && value.cueBall !== 'yellow') return invalid('cueBall')
    if (value.stroke !== undefined && !STROKE_NAMES.includes(value.stroke)) return invalid('stroke')
    const stroke = value.stroke ?? 'follow'
    const range = strokeRange(stroke)
    if (!inRange(value.speed, range.min, range.max)) return invalid('speed')
    const { aim, spin, result } = value
    if (!isObject(aim)) return invalid('aim')
    if (aim.mode !== 'auto' && aim.mode !== 'manual') return invalid('aim.mode')
    if (!inRange(aim.angleDeg, -360, 360)) return invalid('aim.angleDeg')
    if (aim.useLine !== undefined && typeof aim.useLine !== 'boolean') return invalid('aim.useLine')
    if (aim.lineTarget !== undefined && aim.lineTarget !== null && !BALLS.includes(aim.lineTarget)) {
      return invalid('aim.lineTarget')
    }
    if (aim.lineAimDeg !== undefined && aim.lineAimDeg !== null && !isNum(aim.lineAimDeg)) {
      return invalid('aim.lineAimDeg')
    }
    if (!inRange(value.strike, -1, 1)) return invalid('strike')
    if (!isObject(spin)) return invalid('spin')
    if (!inRange(spin.x, -1, 1) || !inRange(spin.y, -1, 1)) return invalid('spin')
    if (Math.hypot(spin.x, spin.y) > SPIN_RADIUS_MAX + TOLERANCE) return invalid('spin radius')
    if (value.compensateSquirt !== undefined && typeof value.compensateSquirt !== 'boolean') {
      return invalid('compensateSquirt')
    }
    if (!isObject(result)) return invalid('result')
    if (typeof result.valid !== 'boolean') return invalid('result.valid')
    if (!Number.isInteger(result.cushionCount) || result.cushionCount < 0) {
      return invalid('result.cushionCount')
    }
    if (!isNum(result.duration) || result.duration < 0) return invalid('result.duration')
    if (result.reason !== null && !REASONS.includes(result.reason)) return invalid('result.reason')
    if (typeof value.kernelVersion !== 'string') return invalid('kernelVersion')
    if (typeof value.kernelBuild !== 'string') return invalid('kernelBuild')
    return {
      kind: 'ok',
      setup: {
        cueBall: value.cueBall,
        stroke,
        speed: value.speed,
        aim: {
          mode: aim.mode,
          angleDeg: aim.angleDeg,
          useLine: aim.useLine ?? false,
          lineTarget: aim.lineTarget ?? null,
          lineAimDeg: aim.lineAimDeg ?? null,
        },
        strike: value.strike,
        spin: { x: spin.x, y: spin.y },
        // Files saved before squirt compensation reproduce without it.
        compensateSquirt: value.compensateSquirt ?? false,
      },
      saved: {
        result: {
          valid: result.valid,
          cushionCount: result.cushionCount,
          duration: result.duration,
          reason: result.reason,
        },
        kernelVersion: value.kernelVersion,
        kernelBuild: value.kernelBuild,
      },
    }
  } catch {
    return invalid('unreadable section')
  }
}

/** New object with every key of `diagram` plus `simulation` (only when section is not null). */
export function withSimulation(diagram, section) {
  if (section === null || section === undefined) return { ...diagram }
  return { ...diagram, simulation: section }
}
