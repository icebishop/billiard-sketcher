import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { simplifyPath } from './simplify.js'

const pt = fc.record({
  x: fc.double({ min: 0, max: 1, noNaN: true }),
  y: fc.double({ min: 0, max: 1, noNaN: true }),
})
const path = fc.array(pt, { minLength: 2, maxLength: 60 })

describe('simplifyPath', () => {
  // Feature: sketcher-2d-simulation, Property 16: Simplification keeps the endpoints and a subsequence of points
  // **Validates: Requirements 10.2, 10.4, 10.7**
  it('keeps first and last points and returns an ordered subsequence of the input', () => {
    fc.assert(
      fc.property(path, fc.double({ min: 0, max: 20, noNaN: true }), (points, eps) => {
        const out = simplifyPath(points, eps)
        expect(out.length).toBeGreaterThanOrEqual(2)
        expect(out[0]).toBe(points[0])
        expect(out[out.length - 1]).toBe(points[points.length - 1])
        // Subsequence by identity, in original order.
        let j = 0
        for (const p of out) {
          while (j < points.length && points[j] !== p) j++
          expect(j).toBeLessThan(points.length)
          j++
        }
      }),
      { numRuns: 100 },
    )
  })

  it('uses the default epsilon with the same guarantees', () => {
    fc.assert(
      fc.property(path, (points) => {
        const out = simplifyPath(points)
        expect(out.length).toBeGreaterThanOrEqual(2)
        expect(out[0]).toBe(points[0])
        expect(out[out.length - 1]).toBe(points[points.length - 1])
      }),
      { numRuns: 100 },
    )
  })
})
