import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { simulationFrameTimes } from './movieFrames.js'

const EPS = 1e-9

describe('simulationFrameTimes', () => {
  // Feature: sketcher-2d-simulation, Property 18: Movie frame times follow 30 fps and the playback speed
  // **Validates: Requirements 11.3, 11.4**
  it('starts at 0, ends at duration, increases strictly, steps by speed/30 and has the right movie length', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1e-3, max: 10, noNaN: true }),
        fc.constantFrom(0.25, 0.5, 1),
        (duration, speed) => {
          const times = simulationFrameTimes(duration, speed)
          const n = times.length
          expect(times[0]).toBe(0)
          expect(times[n - 1]).toBe(duration)
          for (let k = 1; k < n; k++) expect(times[k]).toBeGreaterThan(times[k - 1])
          const step = speed / 30
          for (let k = 1; k < n - 1; k++) {
            expect(Math.abs(times[k] - times[k - 1] - step)).toBeLessThan(EPS)
          }
          const movieLength = (n - 1) / 30
          expect(movieLength).toBeGreaterThanOrEqual(duration / speed - EPS)
          expect(movieLength).toBeLessThan(duration / speed + 1 / 30 + EPS)
        },
      ),
      { numRuns: 200 },
    )
  })
})
