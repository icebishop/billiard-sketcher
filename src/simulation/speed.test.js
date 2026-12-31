import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { speedToV0 } from './spin.js'

describe('speedToV0', () => {
  // Feature: sketcher-2d-simulation, Property 6: Speed conversion stays in the kernel range
  // **Validates: Requirements 4.10**
  it('returns 0 < v0 ≤ 15 for any number, including NaN, Infinity, 0 and negatives', () => {
    const anyNumber = fc.oneof(
      fc.double({ noNaN: false }),
      fc.constantFrom(NaN, Infinity, -Infinity, 0, -0, -1, 1e308, -1e308, Number.MIN_VALUE),
      fc.integer(),
    )
    fc.assert(
      fc.property(anyNumber, (speed) => {
        const v0 = speedToV0(speed)
        expect(Number.isFinite(v0)).toBe(true)
        expect(v0).toBeGreaterThan(0)
        expect(v0).toBeLessThanOrEqual(15)
      }),
      { numRuns: 200 },
    )
  })

  // Feature: sketcher-2d-simulation, Property 6: Speed conversion stays in the kernel range
  // **Validates: Requirements 4.10**
  it('keeps the speed unchanged inside the slider range 0.5..10', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.5, max: 10, noNaN: true }), (speed) => {
        expect(speedToV0(speed)).toBe(speed)
      }),
      { numRuns: 200 },
    )
  })
})
