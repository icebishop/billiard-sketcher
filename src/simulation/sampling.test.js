import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { SAMPLE_DT } from './constants.js'
import { sampleTimes, positionAt } from './sampling.js'

const EPS = 1e-9
const BALLS = ['white', 'yellow', 'red']

const timesArb = fc
  .record({
    duration: fc.double({ min: 0.01, max: 20, noNaN: true }),
    fractions: fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { maxLength: 20 }),
  })
  .map(({ duration, fractions }) => ({
    duration,
    events: fractions.map((f) => f * duration).sort((a, b) => a - b),
  }))

const coord = fc.double({ min: 0, max: 1, noNaN: true })

describe('sampling', () => {
  // Feature: sketcher-2d-simulation, Property 7: Sample times are well formed and interpolation is exact at samples
  it('Property 7: sample times are well formed and interpolation is exact at samples', () => {
    // **Validates: Requirements 5.4**
    expect(() => fc.assert(
      fc.property(
        timesArb,
        fc.array(coord, { minLength: 50, maxLength: 50 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        ({ duration, events }, coords, frac) => {
          const times = sampleTimes(events, duration)
          const n = times.length
          if (times[0] !== 0) return false
          if (times[n - 1] !== duration) return false
          for (let i = 1; i < n; i++) {
            if (!(times[i] > times[i - 1])) return false
            if (times[i] - times[i - 1] > SAMPLE_DT + EPS) return false
          }
          const set = new Set(times)
          for (const e of events) if (set.has(e) !== true) return false

          const paths = {}
          BALLS.forEach((b, k) => {
            const p = new Float64Array(n * 2)
            for (let i = 0; i < 2 * n; i++) p[i] = coords[(k * 200 + i) % coords.length]
            paths[b] = p
          })
          const result = { times, paths }

          // exact at every sample
          for (let i = 0; i < n; i++) {
            const pos = positionAt(result, times[i])
            for (const b of BALLS) {
              if (pos[b].x !== paths[b][2 * i]) return false
              if (pos[b].y !== paths[b][2 * i + 1]) return false
            }
          }
          // inside the bounding box between samples
          for (let i = 0; i < n - 1; i++) {
            const t = times[i] + (times[i + 1] - times[i]) * frac
            const pos = positionAt(result, t)
            for (const b of BALLS) {
              const p = paths[b]
              const xs = [p[2 * i], p[2 * i + 2]]
              const ys = [p[2 * i + 1], p[2 * i + 3]]
              if (pos[b].x < Math.min(...xs) - EPS) return false
              if (pos[b].x > Math.max(...xs) + EPS) return false
              if (pos[b].y < Math.min(...ys) - EPS) return false
              if (pos[b].y > Math.max(...ys) + EPS) return false
            }
          }
          return true
        },
      ),
      { numRuns: 100 },
    )).not.toThrow()
  }, 60000)
})
