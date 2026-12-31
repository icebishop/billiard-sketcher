// Ball placement checks done before a simulation (out of bounds and overlap).
import { BALL_RADIUS_M, CLOTH_MM, EPS_KISS } from './constants.js'
import { toKernel } from './mapping.js'

const NAMES = ['white', 'yellow', 'red']
const HALF_W_M = CLOTH_MM.w / 2000
const HALF_H_M = CLOTH_MM.h / 2000

/**
 * Validate the three ball positions (normalized coordinates).
 * A ball is in bounds when its center is inside the cloth shrunk by the ball
 * radius (tolerance EPS_KISS). Two balls overlap when their center distance
 * is below 2R - EPS_KISS.
 * Out of bounds is reported first.
 *
 * @param {{white:{x:number,y:number}, yellow:{x:number,y:number}, red:{x:number,y:number}}} balls
 * @returns {{ok:true} | {ok:false, code:'outOfBounds'|'overlap', balls:string[]}}
 */
export function validateBalls(balls) {
  const pts = NAMES.map((name) => ({ name, p: toKernel(balls[name]) }))

  // Kernel x spans the short side, kernel y the long side.
  const limX = HALF_H_M - BALL_RADIUS_M + EPS_KISS
  const limY = HALF_W_M - BALL_RADIUS_M + EPS_KISS
  const outside = pts
    .filter(({ p }) => !(Math.abs(p.x) <= limX && Math.abs(p.y) <= limY))
    .map(({ name }) => name)
  if (outside.length > 0) return { ok: false, code: 'outOfBounds', balls: outside }

  const minDist = 2 * BALL_RADIUS_M - EPS_KISS
  const overlapping = new Set()
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[i].p.x - pts[j].p.x, pts[i].p.y - pts[j].p.y)
      if (d < minDist) {
        overlapping.add(pts[i].name)
        overlapping.add(pts[j].name)
      }
    }
  }
  if (overlapping.size > 0) {
    return { ok: false, code: 'overlap', balls: NAMES.filter((n) => overlapping.has(n)) }
  }
  return { ok: true }
}
