import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { judgeShot } from './judge.js'

const ball = fc.integer({ min: 0, max: 3 })
const event = fc.oneof(
  { weight: 4, arbitrary: fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constant('ballBall'), a: ball, b: ball }) },
  { weight: 4, arbitrary: fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constant('cushion'), ball }) },
  { weight: 1, arbitrary: fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constant('rest'), ball }) },
  { weight: 1, arbitrary: fc.record({ t: fc.double({ min: 0, max: 10, noNaN: true }), type: fc.constant('other') }) },
)

// Independent reference model of the rules in design.md (judge.js section).
function reference(events) {
  const CUE = 0
  const OBJECTS = [1, 2]
  // Cue-ball contacts with an object ball, in array order.
  const contacts = []
  events.forEach((ev, index) => {
    if (ev.type !== 'ballBall') return
    const partner = ev.a === CUE ? ev.b : ev.b === CUE ? ev.a : undefined
    if (partner !== undefined && OBJECTS.includes(partner)) contacts.push({ index, partner })
  })
  const first = contacts.length > 0 ? contacts[0] : null
  const second = first ? contacts.find((c) => c.partner !== first.partner) ?? null : null
  const limit = second ? second.index : events.length
  const cushionCount = events.filter((ev, i) => i < limit && ev.type === 'cushion' && ev.ball === CUE).length
  const valid = first !== null && second !== null && cushionCount >= 3
  let reason = null
  if (!valid) reason = !first ? 'noObjectBall' : !second ? 'noSecondBall' : 'fewCushions'
  return { valid, cushionCount, reason, hitFirst: first !== null, hitSecond: second !== null }
}

describe('judgeShot', () => {
  // Feature: sketcher-2d-simulation, Property 9: Judgement matches a reference model
  // **Validates: Requirements 6.1, 6.2, 6.3, 6.4**
  it('matches the reference model for any list of events', () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 40 }), (events) => {
        const got = judgeShot(events, { cue: 0, objects: [1, 2] })
        const ref = reference(events)
        expect(got.valid).toBe(ref.valid)
        expect(got.cushionCount).toBe(ref.cushionCount)
        expect(got.reason).toBe(ref.reason)
        expect(got.hitFirst).toBe(ref.hitFirst)
        expect(got.hitSecond).toBe(ref.hitSecond)
      }),
      { numRuns: 300 },
    )
  })

  it('judges a simple valid three-cushion shot', () => {
    const events = [
      { t: 0.1, type: 'ballBall', a: 0, b: 1 },
      { t: 0.2, type: 'cushion', ball: 0 },
      { t: 0.3, type: 'cushion', ball: 0 },
      { t: 0.4, type: 'cushion', ball: 0 },
      { t: 0.5, type: 'ballBall', a: 2, b: 0 },
    ]
    expect(judgeShot(events)).toMatchObject({ valid: true, cushionCount: 3, reason: null })
  })
})
