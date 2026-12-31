import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { applyStroke, strokeRange } from './stroke.js'

const strokeArb = fc.constantFrom('follow', 'held')
const anyNumber = fc.oneof(
  fc.double({ noNaN: false }),
  fc.constantFrom(NaN, Infinity, -Infinity, 0, -0, -1, 1e308, -1e308, Number.MIN_VALUE),
  fc.integer(),
)

describe('applyStroke', () => {
  // Feature: sketcher-2d-simulation, Property 30: Stroke range keeps the speed inside
  // **Validates: Requirements 17.3, 17.4, 17.5, 17.9**
  it('always returns a speed inside strokeRange(stroke), including non-finite input', () => {
    fc.assert(
      fc.property(anyNumber, strokeArb, (speed, stroke) => {
        const { min, max } = strokeRange(stroke)
        const out = applyStroke(speed, stroke)
        expect(Number.isFinite(out)).toBe(true)
        expect(out).toBeGreaterThanOrEqual(min)
        expect(out).toBeLessThanOrEqual(max)
      }),
      { numRuns: 200 },
    )
  })

  // Feature: sketcher-2d-simulation, Property 30: Stroke range keeps the speed inside
  // **Validates: Requirements 17.3, 17.4, 17.5, 17.9**
  it('returns a speed already inside the range unchanged', () => {
    fc.assert(
      fc.property(strokeArb, fc.double({ min: 0, max: 1, noNaN: true }), (stroke, t) => {
        const { min, max } = strokeRange(stroke)
        const speed = Math.min(max, Math.max(min, min + t * (max - min)))
        expect(applyStroke(speed, stroke)).toBe(speed)
      }),
      { numRuns: 200 },
    )
  })

  it('examples: 6 with held gives 3; 3 with follow stays 3', () => {
    expect(applyStroke(6, 'held')).toBe(3)
    expect(applyStroke(3, 'follow')).toBe(3)
  })
})
