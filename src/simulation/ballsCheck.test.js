import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { validateBalls } from './ballsCheck.js'
import { BALL_RADIUS_M } from './constants.js'

const NAMES = ['white', 'yellow', 'red']
const R = BALL_RADIUS_M
const EPS = 1e-6

// Reference rule written in the Sketcher frame (meters, table center origin).
function reference(balls) {
  const m = Object.fromEntries(
    NAMES.map((n) => [n, { u: (balls[n].x - 0.5) * 2.84, v: (0.5 - balls[n].y) * 1.42 }]),
  )
  const outside = NAMES.filter(
    (n) => !(Math.abs(m[n].u) <= 1.42 - R + EPS && Math.abs(m[n].v) <= 0.71 - R + EPS),
  )
  if (outside.length > 0) return { ok: false, code: 'outOfBounds', balls: outside }
  const over = new Set()
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const d = Math.hypot(m[NAMES[i]].u - m[NAMES[j]].u, m[NAMES[i]].v - m[NAMES[j]].v)
      if (d < 2 * R - EPS) {
        over.add(NAMES[i])
        over.add(NAMES[j])
      }
    }
  }
  if (over.size > 0) return { ok: false, code: 'overlap', balls: NAMES.filter((n) => over.has(n)) }
  return { ok: true }
}

const unit = fc.double({ min: 0, max: 1, noNaN: true })
// Positions mostly inside the table, some slightly outside, to exercise both branches.
const coord = fc.oneof(unit, fc.double({ min: -0.05, max: 1.05, noNaN: true }))
const point = fc.record({ x: coord, y: coord })
// A ball placed close to another one to exercise the overlap branch.
const near = (base) =>
  fc
    .record({ dx: fc.double({ min: -0.03, max: 0.03, noNaN: true }), dy: fc.double({ min: -0.06, max: 0.06, noNaN: true }) })
    .map(({ dx, dy }) => ({ x: base.x + dx, y: base.y + dy }))
const inner = fc.record({
  x: fc.double({ min: 0.1, max: 0.9, noNaN: true }),
  y: fc.double({ min: 0.1, max: 0.9, noNaN: true }),
})
const clustered = inner.chain((white) =>
  fc.record({ white: fc.constant(white), yellow: near(white), red: fc.oneof(point, near(white)) }),
)
const threeBalls = fc.oneof(
  fc.record({ white: point, yellow: point, red: point }),
  clustered,
)

describe('validateBalls', () => {
  // Feature: sketcher-2d-simulation, Property 3: Ball validation matches the reference rule
  // **Validates: Requirements 3.6**
  it('accepts iff the reference rule accepts, otherwise reports the same code and balls', () => {
    fc.assert(
      fc.property(threeBalls, (balls) => {
        const expected = reference(balls)
        const actual = validateBalls(balls)
        expect(actual.ok).toBe(expected.ok)
        if (!expected.ok) {
          expect(actual.code).toBe(expected.code)
          expect([...actual.balls].sort()).toEqual([...expected.balls].sort())
        }
      }),
      { numRuns: 200 },
    )
  })
})
