import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { spinToTip } from './spin.js'

describe('spinToTip', () => {
  // Feature: sketcher-2d-simulation, Property 5: Tip offset stays inside the miscue limit
  // **Validates: Requirements 4.8, 4.9**
  it('keeps a² + b² ≤ 0.25 and preserves the signs of x and y', () => {
    const spin = fc.double({ min: -1, max: 1, noNaN: true })
    fc.assert(
      fc.property(spin, spin, (x, y) => {
        const { a, b } = spinToTip({ x, y })
        expect(a * a + b * b).toBeLessThanOrEqual(0.25)
        // Math.sign(v) + 0 turns -0 into 0, so zeros compare equal.
        expect(Math.sign(a) + 0).toBe(Math.sign(x) + 0)
        expect(Math.sign(b) + 0).toBe(Math.sign(y) + 0)
      }),
      { numRuns: 200 },
    )
  })

  it('returns (0, 0) for (0, 0)', () => {
    const { a, b } = spinToTip({ x: 0, y: 0 })
    expect(a + 0).toBe(0)
    expect(b + 0).toBe(0)
  })
})
