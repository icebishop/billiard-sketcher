// Auto-aim: derives the screen aim angle from cue ball, target ball and contact (toma).
import { BALL_RADIUS_M, CLOTH_MM } from './constants.js'
import { normToMm } from './mapping.js'

const R_MM = BALL_RADIUS_M * 1000
const CONTACT_LIMIT = 0.98

/**
 * Screen angle (degrees, counter-clockwise from screen right) for a shot from
 * `cue` to `target` (normalized coords) with lateral `contact` in -1..1.
 * Positive contact rotates the aim counter-clockwise.
 */
export function deriveAim({ cue, target, contact }) {
  const c0 = normToMm(cue)
  const t0 = normToMm(target)
  const dx = t0.x - c0.x
  const dy = -(t0.y - c0.y) // screen y points down
  const L = Math.hypot(dx, dy)
  const theta0 = (Math.atan2(dy, dx) * 180) / Math.PI
  const raw = Number.isFinite(contact) ? contact : 0
  const c = Math.min(CONTACT_LIMIT, Math.max(-CONTACT_LIMIT, raw))
  if (!(L > 0)) return theta0
  const ratio = Math.min(1, Math.max(-1, (c * 2 * R_MM) / L))
  return theta0 + (Math.asin(ratio) * 180) / Math.PI
}

/**
 * Reads a drawn line (normalized points) as a ray from the cue ball center along the
 * first segment (mm space). The ray stops at the first cushion for the cue center
 * (cloth inset by the ball radius). A ball is hit when 0 < along <= tCushion + 2R and
 * perp <= 2R. The target is the hit ball with the smallest `along` (never the cue).
 * Returns { usable, target, aimDeg, lineContact }:
 * - aimDeg: screen angle of the first segment (counter-clockwise, y up).
 * - lineContact: clamp(signedPerp / 2R, -0.98, 0.98), or null without a target.
 *   signedPerp is positive when the target center lies to the right of the ray.
 * Not usable (all fields null) for fewer than 2 points or a zero-length first segment.
 */
export function pickTargetFromLine(points, balls, cue) {
  const none = { usable: false, target: null, aimDeg: null, lineContact: null }
  if (!Array.isArray(points) || points.length < 2 || !balls || !balls[cue]) return none
  const p0 = normToMm(points[0])
  const p1 = normToMm(points[1])
  const sx = p1.x - p0.x
  const sy = -(p1.y - p0.y) // y up
  const len = Math.hypot(sx, sy)
  if (!(len > 0)) return none
  const ux = sx / len
  const uy = sy / len
  const aimDeg = (Math.atan2(uy, ux) * 180) / Math.PI
  const c = normToMm(balls[cue])
  // Distance along the ray to the first cushion for the cue center.
  let tCushion = Infinity
  const axes = [
    [c.x, ux, CLOTH_MM.w],
    [CLOTH_MM.h - c.y, uy, CLOTH_MM.h], // y up: distance from the bottom edge
  ]
  for (const [pos, u, size] of axes) {
    if (u > 0) tCushion = Math.min(tCushion, (size - R_MM - pos) / u)
    else if (u < 0) tCushion = Math.min(tCushion, (R_MM - pos) / u)
  }
  tCushion = Math.max(0, tCushion)
  let target = null
  let bestAlong = Infinity
  let bestCross = 0
  for (const name of ['white', 'yellow', 'red']) {
    if (name === cue || !balls[name]) continue
    const b = normToMm(balls[name])
    const rx = b.x - c.x
    const ry = -(b.y - c.y)
    const along = rx * ux + ry * uy
    const cross = ux * ry - uy * rx // positive: ball to the left of the ray
    if (along > 0 && along <= tCushion + 2 * R_MM && Math.abs(cross) <= 2 * R_MM && along < bestAlong) {
      bestAlong = along
      bestCross = cross
      target = name
    }
  }
  const lineContact =
    target === null ? null : Math.min(CONTACT_LIMIT, Math.max(-CONTACT_LIMIT, -bestCross / (2 * R_MM)))
  return { usable: true, target, aimDeg, lineContact }
}
