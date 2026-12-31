// Sample times, shot result construction, and interpolation. Pure, no DOM.
import { SAMPLE_DT } from './constants.js'
import { normalizeEvents } from './events.js'
import { judgeShot } from './judge.js'
import { toNorm } from './mapping.js'
import { assignBalls, setupKey } from './setup.js'

/**
 * Strictly increasing sample times: 0, every multiple of dt below the duration,
 * every event time, and the duration.
 */
export function sampleTimes(eventTimes, duration, dt = SAMPLE_DT) {
  const set = new Set([0, duration])
  for (let i = 1; i * dt < duration; i++) set.add(i * dt)
  for (const t of eventTimes) {
    if (Number.isFinite(t) && t >= 0 && t <= duration) set.add(t)
  }
  return Float64Array.from([...set].sort((x, y) => x - y))
}

/**
 * Build a ShotResult from the kernel output (runShot result).
 * Kernel ids: cue 0, target 1, other 2.
 */
export function buildResult({ setup, kernel, version, build }) {
  // Same roles as buildKernelInput: manual mode ignores the line target.
  const lineTarget = setup.aim.mode === 'manual' ? null : (setup.aim.lineTarget ?? null)
  const roles = assignBalls(setup.cueBall, lineTarget)
  const names = [roles.cue, roles.target, roles.other]
  const n = kernel.times.length
  const paths = {}
  names.forEach((name, k) => {
    const src = kernel.positions[k]
    const out = new Float64Array(n * 2)
    for (let i = 0; i < n; i++) {
      const p = toNorm({ x: src[2 * i], y: src[2 * i + 1] })
      out[2 * i] = p.x
      out[2 * i + 1] = p.y
    }
    paths[name] = out
  })
  const { valid, cushionCount, reason } = judgeShot(normalizeEvents(kernel.events))
  return {
    key: setupKey(setup),
    setup,
    duration: kernel.duration,
    times: kernel.times,
    paths,
    judgement: { valid, cushionCount, reason },
    kernelVersion: version,
    kernelBuild: build,
    squirtDeg: kernel.squirtDeg ?? 0,
  }
}

/** Index i of the last sample with times[i] <= t, clamped to [0, n - 1]. */
function lowerIndex(times, t) {
  let lo = 0
  let hi = times.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (times[mid] <= t) lo = mid
    else hi = mid - 1
  }
  return lo
}

function pointAt(times, path, t) {
  const n = times.length
  if (n === 0) return { x: 0, y: 0 }
  if (!(t > times[0])) return { x: path[0], y: path[1] }
  if (t >= times[n - 1]) return { x: path[2 * n - 2], y: path[2 * n - 1] }
  const i = lowerIndex(times, t)
  const t0 = times[i]
  const t1 = times[i + 1]
  if (t === t0) return { x: path[2 * i], y: path[2 * i + 1] }
  const f = (t - t0) / (t1 - t0)
  return {
    x: path[2 * i] + (path[2 * i + 2] - path[2 * i]) * f,
    y: path[2 * i + 1] + (path[2 * i + 3] - path[2 * i + 1]) * f,
  }
}

/** Ball positions in norm coordinates at time t (linear interpolation). */
export function positionAt(result, t) {
  const { times, paths } = result
  return {
    white: pointAt(times, paths.white, t),
    yellow: pointAt(times, paths.yellow, t),
    red: pointAt(times, paths.red, t),
  }
}

/** Norm points of a ball from the first sample up to positionAt(t). */
export function pathPrefix(result, ball, t) {
  const { times } = result
  const path = result.paths[ball]
  const n = times.length
  if (n === 0) return []
  const end = pointAt(times, path, t)
  const points = []
  if (!(t > times[0])) return [end]
  const last = t >= times[n - 1] ? n - 1 : lowerIndex(times, t)
  for (let i = 0; i <= last; i++) {
    if (times[i] === t) break
    points.push({ x: path[2 * i], y: path[2 * i + 1] })
  }
  points.push(end)
  return points
}
