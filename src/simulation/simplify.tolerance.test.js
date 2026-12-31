import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { simplifyPath } from './simplify.js'
import { CLOTH_MM } from './constants.js'

function distToSegment(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function distToPolyline(p, poly) {
  if (poly.length === 1) return Math.hypot(p.x - poly[0].x, p.y - poly[0].y)
  let best = Infinity
  for (let i = 0; i < poly.length - 1; i++) best = Math.min(best, distToSegment(p, poly[i], poly[i + 1]))
  return best
}

const toMm = (p) => ({ x: p.x * CLOTH_MM.w, y: p.y * CLOTH_MM.h })

const pathArb = fc.array(
  fc.record({ x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }) }),
  { minLength: 1, maxLength: 200 },
)

describe('simplifyPath tolerance', () => {
  // Feature: sketcher-2d-simulation, Property 17: Simplified line stays within 1 mm of the path
  // **Validates: Requirements 10.3**
  it('keeps every input point within 1 mm (+1e-9) of the simplified polyline', () => {
    fc.assert(
      fc.property(pathArb, (path) => {
        const simplified = simplifyPath(path, 1).map(toMm)
        return path.map(toMm).every((p) => distToPolyline(p, simplified) <= 1 + 1e-9)
      }),
      { numRuns: 200 },
    )
  })

  it('smoothly curved path stays within tolerance', () => {
    const path = Array.from({ length: 100 }, (_, i) => ({ x: i / 99, y: 0.5 + 0.2 * Math.sin(i / 10) }))
    const s = simplifyPath(path, 1).map(toMm)
    expect(path.map(toMm).every((p) => distToPolyline(p, s) <= 1 + 1e-9)).toBe(true)
  })
})
