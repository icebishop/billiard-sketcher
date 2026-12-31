// Node property tests for the squirt compensation on the vendored kernel.
import { readFileSync } from 'node:fs'
import * as fc from 'fast-check'
import { beforeAll, describe, expect, it } from 'vitest'
import { init } from '../vendor/openbilliards/pool-sdk/index.js'
import * as glue from '../vendor/openbilliards/pool-wasm/pool_wasm.js'
import { measureSquirt, runShot } from './kernelRunner.js'

const WASM_URL = new URL('../vendor/openbilliards/pool-wasm/pool_wasm_bg.wasm', import.meta.url)

// Cue ball at the table center, the other two far away: no contact in the first samples.
const BALLS = () => [
  { id: 0, x: 0, y: 0 },
  { id: 1, x: 0.5, y: 1.0 },
  { id: 2, x: -0.5, y: -1.0 },
]

const spinArb = fc
  .tuple(fc.double({ min: -0.5, max: 0.5, noNaN: true }), fc.double({ min: -0.5, max: 0.5, noNaN: true }))
  .filter(([a, b]) => a * a + b * b <= 0.25)

const angleDiffDeg = (x, y) => {
  let d = ((x - y) * 180) / Math.PI
  d = ((((d + 180) % 360) + 360) % 360) - 180
  return d
}

describe('squirt compensation (vendored kernel in Node)', () => {
  let engine
  beforeAll(async () => {
    engine = await init(glue, readFileSync(WASM_URL))
  })

  // Feature: sketcher-2d-simulation, Property 28: The cue ball leaves along the aim
  // **Validates: Requirements 16.2, 16.9**
  // 60 runs: each run simulates a probe, a residual probe and the shot.
  it('Property 28: the cue ball leaves along the aim', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 10, noNaN: true }),
        spinArb,
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        (v0, [a, b], phi) => {
          const r = runShot(engine, { balls: BALLS(), v0, phi, a, b, compensateSquirt: true })
          expect(r.times[1]).toBeLessThan(0.05)
          const [p] = r.positions
          const dir = Math.atan2(p[3] - p[1], p[2] - p[0])
          expect(Math.abs(angleDiffDeg(dir, phi))).toBeLessThanOrEqual(0.05)
          if (Math.abs(a) > 0.05) {
            expect(r.squirtDeg).not.toBe(0)
            // Sign follows the measured squirt (sign of the side spin dependence).
            const s = measureSquirt(engine, { v0, a, b })
            expect(Math.sign(r.squirtDeg)).toBe(Math.sign((s * 180) / Math.PI))
          }
        },
      ),
      { numRuns: 60 },
    )
  }, 60000)

  // Feature: sketcher-2d-simulation, Property 29: No side spin means no correction
  // **Validates: Requirements 16.5**
  it('Property 29: no side spin means no correction', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 10, noNaN: true }),
        fc.double({ min: -0.5, max: 0.5, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        (v0, b, phi) => {
          expect(measureSquirt(engine, { v0, a: 0, b })).toBe(0)
          const r = runShot(engine, { balls: BALLS(), v0, phi, a: 0, b, compensateSquirt: true })
          expect(r.squirtDeg).toBe(0)
          // Same launch phi as the uncompensated shot: identical trajectory.
          const plain = runShot(engine, { balls: BALLS(), v0, phi, a: 0, b })
          expect(Array.from(r.positions[0])).toEqual(Array.from(plain.positions[0]))
        },
      ),
      { numRuns: 100 },
    )
  })
})
