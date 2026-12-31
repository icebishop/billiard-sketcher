import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { deriveAim } from './aim.js'
import { normToMm } from './mapping.js'
import { BALL_RADIUS_M } from './constants.js'

const R_MM = BALL_RADIUS_M * 1000
const pt = fc.record({
  x: fc.double({ min: 0, max: 1, noNaN: true }),
  y: fc.double({ min: 0, max: 1, noNaN: true }),
})

describe('deriveAim', () => {
  // Feature: sketcher-2d-simulation, Property 4: Derived aim passes at the offset distance
  // **Validates: Requirements 4.6**
  it('aim line passes the target center at |clamp(c)|*2R on the correct side', () => {
    fc.assert(
      fc.property(
        pt,
        pt,
        fc.double({ min: -1, max: 1, noNaN: true }),
        (cue, target, contact) => {
          const c0 = normToMm(cue)
          const t0 = normToMm(target)
          const dx = t0.x - c0.x
          const dy = -(t0.y - c0.y)
          fc.pre(Math.hypot(dx, dy) >= 2 * R_MM)
          const a = (deriveAim({ cue, target, contact }) * Math.PI) / 180
          const ux = Math.cos(a)
          const uy = Math.sin(a)
          // signed cross: positive when the target lies left of the aim line
          const cross = ux * dy - uy * dx
          const c = Math.max(-0.98, Math.min(0.98, contact))
          expect(Math.abs(Math.abs(cross) - Math.abs(c) * 2 * R_MM)).toBeLessThanOrEqual(1e-6)
          if (Math.abs(c) * 2 * R_MM > 1e-6) {
            // aim line passes on the left of the target when c > 0 (target on the right)
            expect(Math.sign(cross)).toBe(c > 0 ? -1 : 1)
          } else {
            expect(Math.abs(cross)).toBeLessThanOrEqual(1e-6)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
