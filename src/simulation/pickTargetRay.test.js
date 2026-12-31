import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { pickTargetFromLine } from './aim.js'
import { buildKernelInput } from './setup.js'
import { screenAngleToPhi } from './mapping.js'
import { BALL_RADIUS_M, CLOTH_MM } from './constants.js'

const R = BALL_RADIUS_M * 1000
const NUM_RUNS = Number(process.env.NUM_RUNS) || 100

// ---- Independent reference model (mm space, y up) ----
const toMm = (p) => ({ x: p.x * CLOTH_MM.w, y: (1 - p.y) * CLOTH_MM.h })

/** Smallest positive t at which the cue center (inset by R) leaves the playable rectangle. */
function cushionLimit(c, d) {
  const ts = []
  if (d.x > 0) ts.push((CLOTH_MM.w - R - c.x) / d.x)
  if (d.x < 0) ts.push((R - c.x) / d.x)
  if (d.y > 0) ts.push((CLOTH_MM.h - R - c.y) / d.y)
  if (d.y < 0) ts.push((R - c.y) / d.y)
  return Math.max(0, Math.min(...ts))
}

/** Returns { hits: [{name, along}] sorted by along, first: name|null } for a first segment (norm coords). */
function refRay(p0, p1, balls, cue) {
  const a = toMm(p0)
  const b = toMm(p1)
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }
  const c = toMm(balls[cue])
  const limit = cushionLimit(c, d)
  const hits = []
  for (const name of Object.keys(balls)) {
    if (name === cue) continue
    const q = toMm(balls[name])
    const along = (q.x - c.x) * d.x + (q.y - c.y) * d.y
    const perp = Math.abs((q.x - c.x) * d.y - (q.y - c.y) * d.x)
    if (along > 0 && perp <= 2 * R && along <= limit + 2 * R) hits.push({ name, along })
  }
  hits.sort((m, n) => m.along - n.along)
  return { hits, first: hits.length ? hits[0].name : null, theta: (Math.atan2(d.y, d.x) * 180) / Math.PI }
}

// ---- Generators ----
const coord = fc.double({ min: 0.03, max: 0.97, noNaN: true })
const pointArb = fc.record({ x: coord, y: coord })
const ballsArb = fc.record({ white: pointArb, yellow: pointArb, red: pointArb })
const cueArb = fc.constantFrom('white', 'yellow')
const angleArb = fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true })

/** Line whose first segment starts at `start` with screen angle `deg` (y up) and length `lenMm`. */
function lineFrom(start, deg, lenMm, extra) {
  const rad = (deg * Math.PI) / 180
  const p1 = { x: start.x + (Math.cos(rad) * lenMm) / CLOTH_MM.w, y: start.y - (Math.sin(rad) * lenMm) / CLOTH_MM.h }
  return [start, p1, ...extra]
}
const lenArb = fc.double({ min: 20, max: 1500, noNaN: true })
const extraArb = fc.array(pointArb, { maxLength: 3 })

const angDiff = (a, b) => (((a - b) % 360) + 540) % 360 - 180

describe('pickTargetFromLine ray rule (properties)', () => {
  // Feature: sketcher-2d-simulation, Property 24: Cushion-first lines launch along the first segment
  it('Property 24: cushion-first lines give null target and the first segment angle', () => {
    // Validates: Requirements 14.13, 14.17
    let checked = 0
    fc.assert(
      fc.property(ballsArb, cueArb, pointArb, angleArb, lenArb, extraArb, fc.double({ min: -1, max: 1, noNaN: true }), (balls, cue, start, deg, len, extra, strike) => {
        const line = lineFrom(start, deg, len, extra)
        const ref = refRay(line[0], line[1], balls, cue)
        fc.pre(ref.first === null)
        checked++
        const r = pickTargetFromLine(line, balls, cue)
        expect(r.usable).toBe(true)
        expect(r.target).toBeNull()
        expect(r.lineContact).toBeNull()
        expect(Math.abs(angDiff(r.aimDeg, ref.theta))).toBeLessThan(1e-6)

        // buildKernelInput launches along that angle and ignores the contact value.
        const mk = (s) =>
          buildKernelInput({
            cueBall: cue,
            balls,
            speed: 3,
            aim: { mode: 'manual', angleDeg: r.aimDeg, lineTarget: null },
            strike: s,
            spin: { x: 0, y: 0 },
          })
        const a = mk(strike)
        const b = mk(0)
        expect(a.phi).toBeCloseTo(screenAngleToPhi(r.aimDeg), 9)
        expect(a.phi).toBe(b.phi)
      }),
      { numRuns: NUM_RUNS },
    )
    expect(checked).toBeGreaterThan(0)
  })

  // Feature: sketcher-2d-simulation, Property 25: First ball along the ray is the target
  it('Property 25: the target is the hit ball with the smallest distance along the ray, never the cue', () => {
    // Validates: Requirements 14.2, 14.12
    fc.assert(
      fc.property(
        ballsArb,
        cueArb,
        fc.constantFrom('white', 'yellow', 'red'),
        fc.double({ min: -1, max: 1, noNaN: true }),
        pointArb,
        lenArb,
        extraArb,
        (balls, cue, aimAt, offset, start, len, extra) => {
          // Real setups cannot overlap: every pair of balls must be more than 2R apart.
          const names = Object.keys(balls)
          for (let i = 0; i < 3; i++) {
            for (let j = i + 1; j < 3; j++) {
              const a = toMm(balls[names[i]])
              const b = toMm(balls[names[j]])
              fc.pre(Math.hypot(a.x - b.x, a.y - b.y) > 2 * R)
            }
          }
          const object = aimAt === cue ? (cue === 'white' ? 'yellow' : 'white') : aimAt
          // Aim at an object ball with a lateral offset that keeps it within 2R of the ray.
          const c = toMm(balls[cue])
          const q = toMm(balls[object])
          const dist = Math.hypot(q.x - c.x, q.y - c.y)
          fc.pre(dist > 2 * R)
          const deg = (Math.atan2(q.y - c.y, q.x - c.x) * 180) / Math.PI + (Math.asin((offset * 1.9 * R) / dist) * 180) / Math.PI
          const line = lineFrom(start, deg, len, extra)
          const ref = refRay(line[0], line[1], balls, cue)
          fc.pre(ref.hits.length > 0)
          const r = pickTargetFromLine(line, balls, cue)
          expect(r.usable).toBe(true)
          expect(r.target).toBe(ref.first)
          expect(r.target).not.toBe(cue)
          expect(r.lineContact).not.toBeNull()
          expect(Math.abs(r.lineContact)).toBeLessThanOrEqual(0.98)
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })
})
