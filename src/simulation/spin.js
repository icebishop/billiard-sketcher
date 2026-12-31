// Spin widget values and speed -> kernel cue parameters.
import { KERNEL_V0_MAX, SPEED } from './constants.js'

const WIDGET_LIMIT = 0.8
const TIP_LIMIT = 0.5
const SCALE = TIP_LIMIT / WIDGET_LIMIT

/** Spin widget {x, y} (-1..1) -> kernel tip offset {a, b}, with a² + b² ≤ 0.25. */
export function spinToTip({ x, y }) {
  let px = Number.isFinite(x) ? x : 0
  let py = Number.isFinite(y) ? y : 0
  const r = Math.hypot(px, py)
  if (r > WIDGET_LIMIT) {
    px *= WIDGET_LIMIT / r
    py *= WIDGET_LIMIT / r
  }
  let a = px * SCALE
  let b = py * SCALE
  // Rounding can overshoot 0.25 by one ulp; shrink until the bound holds exactly.
  while (a * a + b * b > TIP_LIMIT * TIP_LIMIT) {
    a *= 1 - Number.EPSILON
    b *= 1 - Number.EPSILON
  }
  return { a, b }
}

/** Speed (m/s) -> kernel v0 in (0, 15]. */
export function speedToV0(speed) {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return SPEED.default
  if (speed <= 0) return SPEED.min
  return Math.min(speed, KERNEL_V0_MAX)
}
