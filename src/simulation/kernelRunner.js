// Kernel runner shared by the Web Worker and the Node tests. No DOM code.
import { ScenarioBuilder, ShotBuilder } from '../vendor/openbilliards/pool-sdk/index.js'
import { CAROM_EQUIPMENT, SIM_SEED } from './constants.js'
import { sampleTimes } from './sampling.js'

const TABLE_WIDTH_M = 1.42
const TABLE_LENGTH_M = 2.84
const TABLE_TOLERANCE_M = 0.005

/** Error with a machine-readable `code` (`wrongTable`, `kernel`). */
export class KernelRunnerError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'KernelRunnerError'
    this.code = code
  }
}

/**
 * Build the kernel scenario for a shot.
 * input: { balls: [{id, x, y}] (ids 0, 1, 2), v0, phi, a, b }
 */
export function buildScenario(engine, input) {
  const template = engine.caromStart(true, SIM_SEED, CAROM_EQUIPMENT)
  const table = template.system.table
  if (
    Math.abs(table.width - TABLE_WIDTH_M) > TABLE_TOLERANCE_M ||
    Math.abs(table.length - TABLE_LENGTH_M) > TABLE_TOLERANCE_M
  ) {
    throw new KernelRunnerError(
      'wrongTable',
      `Unexpected table size ${table.width} x ${table.length} m`,
    )
  }
  const params = template.system.balls.find((b) => b.id === 0).params
  const builder = new ScenarioBuilder(table)
  for (const ball of input.balls) {
    builder.ball(ball.id, { x: ball.x, y: ball.y, params })
  }
  const shot = new ShotBuilder()
    .v0(input.v0)
    .phi(input.phi)
    .theta(0)
    .tip(input.a, input.b)
    .seed(SIM_SEED)
    .build(template.options?.cue)
  return builder
    .equipment(template.system.equipment ?? CAROM_EQUIPMENT)
    .options(template.options)
    .shot(shot)
    .build()
}

/** Reduce a raw kernel event to { t, kind, ball, b1, b2 }. */
function reduceEvent(ev) {
  if (typeof ev.kind === 'string') return { t: ev.t, kind: ev.kind }
  const kind = Object.keys(ev.kind)[0]
  const data = ev.kind[kind] ?? {}
  const out = { t: ev.t, kind }
  if (data.ball !== undefined) out.ball = data.ball
  if (data.b1 !== undefined) out.b1 = data.b1
  if (data.b2 !== undefined) out.b2 = data.b2
  return out
}

const PROBE_T = 0.02
const RESIDUAL_LIMIT_RAD = (0.01 * Math.PI) / 180
const normalizeAngle = (x) => {
  let r = x % (2 * Math.PI)
  if (r > Math.PI) r -= 2 * Math.PI
  else if (r <= -Math.PI) r += 2 * Math.PI
  return r
}

/**
 * Deviation (radians, in (-pi, pi]) between the launch phi and the initial direction
 * of the cue ball, measured by a probe with only the cue ball (id 0) at the table
 * center. The kernel accepts a single-ball scenario. The ball is alone and at least
 * 0.2 m from any cushion at t = 0.02 s (v0 <= 10), so the probe sees no contact.
 */
function probeDeviation(engine, { v0, a, b, phi }) {
  const scenario = buildScenario(engine, { balls: [{ id: 0, x: 0, y: 0 }], v0, phi, a, b })
  let json
  try {
    json = engine.simulateJson(scenario)
  } catch (err) {
    throw new KernelRunnerError('kernel', String(err?.message ?? err))
  }
  const sampler = engine.sampler(json)
  try {
    const i = sampler.ballIds.indexOf(0)
    sampler.sampleAt(0)
    let o = sampler.offset(i)
    const x0 = sampler.data[o]
    const y0 = sampler.data[o + 1]
    sampler.sampleAt(PROBE_T)
    o = sampler.offset(i)
    const dx = sampler.data[o] - x0
    const dy = sampler.data[o + 1] - y0
    return normalizeAngle(Math.atan2(dy, dx) - phi)
  } finally {
    sampler.free()
  }
}

/**
 * Cue squirt in radians for a launch speed and tip offset: the initial direction of
 * the cue ball minus the launch phi (probe along kernel +y). Returns 0 without
 * simulating when a === 0.
 */
export function measureSquirt(engine, { v0, a, b }) {
  if (a === 0) return 0
  return probeDeviation(engine, { v0, a, b, phi: Math.PI / 2 })
}

/**
 * Kernel phi that makes the cue ball leave along `phi`: phi - squirt, with one
 * residual check at the compensated angle and one extra step when it exceeds 0.01 deg.
 * Returns { phi, squirt } (squirt = total correction in radians).
 */
function compensate(engine, { v0, a, b, phi }) {
  const s = measureSquirt(engine, { v0, a, b })
  if (s === 0) return { phi, squirt: 0 }
  let sent = phi - s
  const residual = probeDeviation(engine, { v0, a, b, phi: sent })
  // Direction error relative to the requested aim: (sent + residual) - phi.
  const error = normalizeAngle(sent + residual - phi)
  if (Math.abs(error) > RESIDUAL_LIMIT_RAD) sent -= error
  return { phi: sent, squirt: phi - sent }
}

/**
 * Simulate a shot and sample the ball positions.
 * Returns { version, duration, events, times, positions } where positions is
 * [Float64Array, Float64Array, Float64Array] (kernel x, y interleaved, ids 0, 1, 2).
 */
export function runShot(engine, input) {
  let launch = input
  let squirt = 0
  if (input.compensateSquirt === true) {
    const c = compensate(engine, input)
    launch = { ...input, phi: c.phi }
    squirt = c.squirt
  }
  const scenario = buildScenario(engine, launch)
  let json
  try {
    json = engine.simulateJson(scenario)
  } catch (err) {
    throw new KernelRunnerError('kernel', String(err?.message ?? err))
  }
  const record = JSON.parse(json)
  const rawEvents = record.events
  const duration = rawEvents.length ? rawEvents[rawEvents.length - 1].t : 0
  const events = rawEvents.map(reduceEvent)
  const times = sampleTimes(
    events.map((e) => e.t),
    duration,
  )

  const sampler = engine.sampler(json)
  try {
    const ids = [0, 1, 2]
    const index = ids.map((id) => sampler.ballIds.indexOf(id))
    const positions = ids.map(() => new Float64Array(times.length * 2))
    for (let i = 0; i < times.length; i++) {
      sampler.sampleAt(times[i])
      for (let k = 0; k < ids.length; k++) {
        const o = sampler.offset(index[k])
        positions[k][2 * i] = sampler.data[o]
        positions[k][2 * i + 1] = sampler.data[o + 1]
      }
    }
    return {
      version: engine.version(),
      duration,
      events,
      times,
      positions,
      squirtDeg: (squirt * 180) / Math.PI,
    }
  } finally {
    sampler.free()
  }
}
