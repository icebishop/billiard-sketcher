import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { toKernel, toNorm, screenAngleToPhi, phiToScreenAngle } from './mapping.js'

describe('mapping round trip', () => {
  // Feature: sketcher-2d-simulation, Property 1: Mapping round trip
  // **Validates: Requirements 3.2, 3.3**
  it('toNorm(toKernel(p)) returns p within 1e-9 for any p in [0, 1]^2', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (x, y) => {
          const back = toNorm(toKernel({ x, y }))
          expect(Math.abs(back.x - x)).toBeLessThanOrEqual(1e-9)
          expect(Math.abs(back.y - y)).toBeLessThanOrEqual(1e-9)
        },
      ),
      { numRuns: 200 },
    )
  })

  it('maps the table center and a corner to known kernel positions', () => {
    expect(toKernel({ x: 0.5, y: 0.5 })).toEqual({ x: 0, y: 0 })
    const k = toKernel({ x: 1, y: 1 })
    expect(k.x).toBeCloseTo(0.71, 12)
    expect(k.y).toBeCloseTo(1.42, 12)
  })

  it('screen angle round trip through phi', () => {
    fc.assert(
      fc.property(fc.double({ min: -360, max: 360, noNaN: true }), (deg) => {
        expect(Math.abs(phiToScreenAngle(screenAngleToPhi(deg)) - deg)).toBeLessThanOrEqual(1e-9)
      }),
      { numRuns: 100 },
    )
  })
})
