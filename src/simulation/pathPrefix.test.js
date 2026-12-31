import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { pathPrefix, positionAt } from './sampling.js'

const BALLS = ['white', 'yellow', 'red']

// Random shot result: strictly increasing times starting at 0, one path per ball.
const resultArb = fc
  .integer({ min: 2, max: 40 })
  .chain((n) =>
    fc.record({
      steps: fc.array(fc.double({ min: 1e-3, max: 0.5, noNaN: true }), {
        minLength: n - 1,
        maxLength: n - 1,
      }),
      coords: fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
        minLength: 6 * n,
        maxLength: 6 * n,
      }),
    }),
  )
  .map(({ steps, coords }) => {
    const times = [0]
    for (const s of steps) times.push(times[times.length - 1] + s)
    const n = times.length
    const paths = {}
    BALLS.forEach((b, k) => {
      paths[b] = Float64Array.from(coords.slice(2 * n * k, 2 * n * (k + 1)))
    })
    return { times: Float64Array.from(times), paths, duration: times[n - 1] }
  })

// Times in [0, duration], biased to include exact sample times and the bounds.
const timeArb = (result) =>
  fc.oneof(
    fc.double({ min: 0, max: 1, noNaN: true }).map((f) => f * result.duration),
    fc.constantFrom(...result.times),
  )

describe('pathPrefix', () => {
  // Feature: sketcher-2d-simulation, Property 15: Travelled path is a growing prefix
  // **Validates: Requirements 7.3**
  it('starts at the first point, ends at positionAt(t1) and is a prefix of the later path', () => {
    fc.assert(
      fc.property(
        resultArb.chain((result) =>
          fc.tuple(
            fc.constant(result),
            fc.constantFrom(...BALLS),
            timeArb(result),
            timeArb(result),
          ),
        ),
        ([result, ball, a, b]) => {
          const t1 = Math.min(a, b)
          const t2 = Math.max(a, b)
          const p1 = pathPrefix(result, ball, t1)
          const p2 = pathPrefix(result, ball, t2)
          const path = result.paths[ball]
          expect(p1.length).toBeGreaterThanOrEqual(1)
          expect(p1[0]).toEqual({ x: path[0], y: path[1] })
          expect(p1[p1.length - 1]).toEqual(positionAt(result, t1)[ball])
          expect(p2.length).toBeGreaterThanOrEqual(p1.length)
          expect(p2.slice(0, p1.length - 1)).toEqual(p1.slice(0, -1))
        },
      ),
      { numRuns: 200 },
    )
  })
})
