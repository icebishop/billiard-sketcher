import * as fc from 'fast-check'
import { describe, it } from 'vitest'
import { toKernel, normToMm, screenAngleToPhi } from './mapping.js'

const unit = fc.double({ min: 0, max: 1, noNaN: true })
const point = fc.record({ x: unit, y: unit })

// Wrap an angle difference into (-pi, pi].
const angleDiff = (a, b) => {
  let d = a - b
  while (d > Math.PI) d -= 2 * Math.PI
  while (d <= -Math.PI) d += 2 * Math.PI
  return d
}

describe('Coordinate_Mapper rigid motion', () => {
  // Feature: sketcher-2d-simulation, Property 2: Mapping is a rigid motion inside the table
  // **Validates: Requirements 3.1**
  it('keeps points inside the table, preserves distances, and maps angles', () => {
    fc.assert(
      fc.property(
        point,
        point,
        fc.double({ min: -360, max: 360, noNaN: true }),
        (p, q, deg) => {
          const kp = toKernel(p)
          const kq = toKernel(q)

          // Inside the kernel table rectangle.
          for (const k of [kp, kq]) {
            if (Math.abs(k.x) > 0.71 + 1e-12) return false
            if (Math.abs(k.y) > 1.42 + 1e-12) return false
          }

          // Distance in meters equals the distance in mm on the cloth / 1000.
          const mp = normToMm(p)
          const mq = normToMm(q)
          const dMm = Math.hypot(mp.x - mq.x, mp.y - mq.y)
          const dKernel = Math.hypot(kp.x - kq.x, kp.y - kq.y)
          if (Math.abs(dKernel - dMm / 1000) > 1e-9) return false

          // A unit step in a screen direction (x right, y up) maps to a
          // kernel vector whose direction angle equals phi.
          const rad = (deg * Math.PI) / 180
          const step = 0.1 // meters
          const base = { x: 0.5, y: 0.5 }
          const moved = {
            x: base.x + (Math.cos(rad) * step) / 2.84,
            y: base.y - (Math.sin(rad) * step) / 1.42,
          }
          const kb = toKernel(base)
          const km = toKernel(moved)
          const dir = Math.atan2(km.y - kb.y, km.x - kb.x)
          return Math.abs(angleDiff(dir, screenAngleToPhi(deg))) < 1e-9
        },
      ),
      { numRuns: 200 },
    )
  })
})
