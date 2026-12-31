import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { judgeShot } from './judge.js'

const ballArb = fc.integer({ min: 0, max: 3 })
const eventArb = fc.oneof(
  fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constant('cushion'), ball: ballArb }),
  fc.record({
    t: fc.double({ min: 0, max: 10, noNaN: true }),
    type: fc.constant('ballBall'),
    a: ballArb,
    b: ballArb,
  }),
  fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constantFrom('rest', 'other') }),
)

const pick = (r) => ({ valid: r.valid, cushionCount: r.cushionCount, reason: r.reason })

describe('judgeShot events after the second hit', () => {
  // Feature: sketcher-2d-simulation, Property 10: Events after the second hit do not change the judgement
  // **Validates: Requirements 6.7**
  it('appending or removing events after the second contact leaves valid, cushionCount and reason unchanged', () => {
    fc.assert(
      fc.property(
        fc.array(eventArb, { maxLength: 30 }),
        fc.array(eventArb, { maxLength: 15 }),
        (events, extra) => {
          const base = judgeShot(events)
          if (base.secondHitIndex < 0) return // property only applies when the second ball is hit
          const head = events.slice(0, base.secondHitIndex + 1)
          const tail = events.slice(base.secondHitIndex + 1)
          expect(pick(judgeShot(head))).toEqual(pick(base))
          expect(pick(judgeShot([...events, ...extra]))).toEqual(pick(base))
          expect(pick(judgeShot([...head, ...extra]))).toEqual(pick(base))
          expect(tail).toBeDefined()
        },
      ),
      { numRuns: 200 },
    )
  })
})
