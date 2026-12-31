import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { judgeShot } from './judge.js'

const eventArb = fc.oneof(
  fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constant('cushion'), ball: fc.integer({ min: 0, max: 2 }) }),
  fc.record({
    t: fc.double({ min: 0, max: 10, noNaN: true }),
    type: fc.constant('ballBall'),
    a: fc.integer({ min: 0, max: 2 }),
    b: fc.integer({ min: 0, max: 2 }),
  }),
  fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constant('rest') }),
)

describe('judgeShot extra cushions', () => {
  // Feature: sketcher-2d-simulation, Property 11: Extra cushions before the second hit never lower the count
  // **Validates: Requirements 6.8**
  it('inserting a cue cushion before the second hit never lowers cushionCount', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 30 }), fc.nat(), (events, pos) => {
        const before = judgeShot(events)
        // Positions up to and including the second-hit index are "before the second contact".
        const limit = before.secondHitIndex >= 0 ? before.secondHitIndex : events.length
        const p = pos % (limit + 1)
        const extra = { t: 0, type: 'cushion', ball: 0 }
        const modified = [...events.slice(0, p), extra, ...events.slice(p)]
        const after = judgeShot(modified)
        expect(after.cushionCount).toBeGreaterThanOrEqual(before.cushionCount)
      }),
      { numRuns: 200 },
    )
  })
})
