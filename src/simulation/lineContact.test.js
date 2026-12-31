import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { pickTargetFromLine, deriveAim } from './aim.js'
import { BALL_RADIUS_M, CLOTH_MM } from './constants.js'

const R = BALL_RADIUS_M * 1000
const NUM_RUNS = 100

const toMm = (p) => ({ x: p.x * CLOTH_MM.w, y: (1 - p.y) * CLOTH_MM.h })
const coord = fc.double({ min: 0.03, max: 0.97, noNaN: true })
const pointArb = fc.record({ x: coord, y: coord })
const ballsArb = fc.record({ white: pointArb, yellow: pointArb, red: pointArb })
const cueArb = fc.constantFrom('white', 'yellow')
const lenArb = fc.double({ min: 20, max: 1500, noNaN: true })
const extraArb = fc.array(pointArb, { maxLength: 3 })
const angDiff = (a, b) => (((a - b) % 360) + 540) % 360 - 180

/** Line whose first segment starts at `start`, screen angle `deg` (y up), length `lenMm` (mm space aspect ratio). */
function lineFrom(start, deg, lenMm, extra) {
  const rad = (deg * Math.PI) / 180
  const p1 = { x: start.x + (Math.cos(rad) * lenMm) / CLOTH_MM.w, y: start.y - (Math.sin(rad) * lenMm) / CLOTH_MM.h }
  return [start, p1, ...extra]
}

describe('line contact reproduces the line angle (properties)', () => {
  // Feature: sketcher-2d-simulation, Property 27: The line contact reproduces the line angle
  it('Property 27: deriveAim equals the line angle and re-picking is idempotent', () => {
    // Validates: Requirements 14.18, 14.20, 14.21
    let checked = 0
    fc.assert(
      fc.property(
        ballsArb,
        cueArb,
        fc.constantFrom('white', 'yellow', 'red'),
        fc.double({ min: -0.98, max: 0.98, noNaN: true }),
        pointArb,
        lenArb,
        extraArb,
        (balls, cue, aimAt, offset, start, len, extra) => {
          // Real setups never overlap; coincident balls tie on distance and make the pick ambiguous.
          const names = ['white', 'yellow', 'red']
          for (let i = 0; i < 3; i++) {
            for (let j = i + 1; j < 3; j++) {
              const a = toMm(balls[names[i]])
              const b = toMm(balls[names[j]])
              fc.pre(Math.hypot(a.x - b.x, a.y - b.y) > 2 * R * 1.01)
            }
          }
          const object = aimAt === cue ? (cue === 'white' ? 'yellow' : 'white') : aimAt
          const c = toMm(balls[cue])
          const q = toMm(balls[object])
          const dist = Math.hypot(q.x - c.x, q.y - c.y)
          fc.pre(dist > 2 * R * 1.01)
          const deg = (Math.atan2(q.y - c.y, q.x - c.x) * 180) / Math.PI + (Math.asin((offset * 2 * R) / dist) * 180) / Math.PI
          const line = lineFrom(start, deg, len, extra)
          const r = pickTargetFromLine(line, balls, cue)
          fc.pre(r.usable && r.target !== null)
          // Keep to |signedPerp| <= 0.98 * 2R (not clamped).
          fc.pre(Math.abs(r.lineContact) < 0.98)
          checked++

          const aim = deriveAim({ cue: balls[cue], target: balls[r.target], contact: r.lineContact })
          expect(Math.abs(angDiff(aim, r.aimDeg))).toBeLessThan(1e-6)

          // Idempotence: re-pick from a line with the resulting angle.
          const line2 = lineFrom(start, aim, len, extra)
          const r2 = pickTargetFromLine(line2, balls, cue)
          expect(r2.target).toBe(r.target)
          expect(Math.abs(r2.lineContact - r.lineContact)).toBeLessThan(1e-6)
          expect(Math.abs(angDiff(r2.aimDeg, aim))).toBeLessThan(1e-6)
        },
      ),
      { numRuns: NUM_RUNS },
    )
    expect(checked).toBeGreaterThan(0)
  })
})
