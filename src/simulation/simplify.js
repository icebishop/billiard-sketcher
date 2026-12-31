// Path simplification (Ramer–Douglas–Peucker) and conversion to a Sketcher line.
import { CLOTH_MM, SIMPLIFY_EPSILON_MM } from './constants.js'

/** Distance from point p to segment a-b (all in mm). */
function distToSegment(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/**
 * Ramer–Douglas–Peucker on normalized points `{x, y}`, measured in mm
 * (x·2840, y·1420). Keeps the first and last points and returns a subsequence
 * of the input points in their original order. Every input point ends up
 * within `epsilonMm` of the output polyline.
 */
export function simplifyPath(points, epsilonMm = SIMPLIFY_EPSILON_MM) {
  if (!Array.isArray(points) || points.length <= 2) return Array.isArray(points) ? [...points] : []
  const mm = points.map((p) => ({ x: p.x * CLOTH_MM.w, y: p.y * CLOTH_MM.h }))
  const keep = new Array(points.length).fill(false)
  keep[0] = true
  keep[points.length - 1] = true
  const stack = [[0, points.length - 1]]
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()
    let maxDist = -1
    let idx = -1
    for (let i = lo + 1; i < hi; i++) {
      const d = distToSegment(mm[i], mm[lo], mm[hi])
      if (d > maxDist) {
        maxDist = d
        idx = i
      }
    }
    if (idx !== -1 && maxDist > epsilonMm) {
      keep[idx] = true
      stack.push([lo, idx], [idx, hi])
    }
  }
  return points.filter((_, i) => keep[i])
}

/**
 * Builds a Sketcher_Line from a Ball_Path, with the same defaults as
 * `finishCurrentLine` in TableCanvas.jsx (cyan, solid, width 2, no arrow).
 * `id` is the ball name and becomes the suffix of the line id.
 */
export function pathToLine(path, { id }) {
  return {
    id: `line-${Date.now()}-${id}`,
    points: simplifyPath(path).map((p) => ({ x: p.x, y: p.y })),
    color: '#06b6d4',
    style: 'solid',
    width: 2,
    isArrow: false,
  }
}
