import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { parseSimulationSection } from './serialize.js'

const validSection = () => ({
  schema: 1,
  cueBall: 'white',
  speed: 3,
  aim: { mode: 'auto', angleDeg: 12.5, useLine: true, lineTarget: 'yellow' },
  strike: -0.5,
  spin: { x: 0.1, y: -0.2 },
  result: { valid: true, cushionCount: 3, duration: 6.42, reason: null },
  kernelVersion: '0.1.0+snapshot',
  kernelBuild: 'abcdef123456',
})

// Values of a wrong type for any field (never a valid value for the fields below).
const wrongType = fc.oneof(
  fc.string({ minLength: 1 }).filter((s) => !['white', 'yellow', 'red', 'auto', 'manual'].includes(s)),
  fc.boolean(),
  fc.constant(NaN),
  fc.constant(Infinity),
  fc.constant(-Infinity),
  fc.array(fc.integer(), { maxLength: 3 }),
  fc.constant(null),
)

const outOfRange = (lo, hi) =>
  fc.oneof(
    fc.double({ min: hi + 1e-3, max: 1e6, noNaN: true }),
    fc.double({ min: -1e6, max: lo - 1e-3, noNaN: true }),
  )

// Each case returns a section that breaks exactly one rule of the design.
const brokenSection = fc.oneof(
  // wrong type or missing top-level field
  fc
    .tuple(
      fc.constantFrom(
        'schema', 'cueBall', 'speed', 'aim', 'strike', 'spin', 'result', 'kernelVersion', 'kernelBuild',
      ),
      wrongType,
    )
    // a string is a valid kernelVersion / kernelBuild, so skip that combination
    .filter(([key, v]) => !(typeof v === 'string' && (key === 'kernelVersion' || key === 'kernelBuild')))
    .map(([key, v]) => ({ ...validSection(), [key]: v })),
  fc
    .constantFrom(
      'schema', 'cueBall', 'speed', 'aim', 'strike', 'spin', 'result', 'kernelVersion', 'kernelBuild',
    )
    .map((key) => {
      const s = validSection()
      delete s[key]
      return s
    }),
  // unknown schema
  fc.integer({ min: -5, max: 50 }).filter((n) => n !== 1).map((n) => ({ ...validSection(), schema: n })),
  // out-of-range numbers
  outOfRange(0.5, 10).map((v) => ({ ...validSection(), speed: v })),
  outOfRange(-1, 1).map((v) => ({ ...validSection(), strike: v })),
  outOfRange(-360, 360).map((v) => ({ ...validSection(), aim: { mode: 'manual', angleDeg: v } })),
  outOfRange(-1, 1).map((v) => ({ ...validSection(), spin: { x: v, y: 0 } })),
  outOfRange(-1, 1).map((v) => ({ ...validSection(), spin: { x: 0, y: v } })),
  // spin radius above 0.8 while each component is in [-1, 1]
  fc
    .tuple(fc.double({ min: 0.81, max: 1, noNaN: true }), fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }))
    .map(([r, a]) => ({
      ...validSection(),
      spin: { x: Math.max(-1, Math.min(1, r * Math.cos(a))), y: Math.max(-1, Math.min(1, r * Math.sin(a))) },
    }))
    .filter((s) => Math.hypot(s.spin.x, s.spin.y) > 0.8 + 1e-6),
  // bad nested aim / result fields
  wrongType.map((v) => ({ ...validSection(), aim: { mode: v, angleDeg: 0 } })),
  wrongType.map((v) => ({ ...validSection(), aim: { mode: 'auto', angleDeg: v } })),
  wrongType
    .filter((v) => typeof v !== 'boolean')
    .map((v) => ({ ...validSection(), aim: { ...validSection().aim, useLine: v } })),
  wrongType
    .filter((v) => typeof v !== 'boolean' && v !== undefined)
    .map((v) => ({ ...validSection(), compensateSquirt: v })),
  wrongType
    .filter((v) => v !== null)
    .map((v) => ({ ...validSection(), aim: { ...validSection().aim, lineTarget: v } })),
  wrongType
    .filter((v) => v !== null)
    .map((v) => ({ ...validSection(), aim: { ...validSection().aim, lineAimDeg: v } })),
  wrongType
    .filter((v) => typeof v !== 'boolean')
    .map((v) => ({ ...validSection(), result: { ...validSection().result, valid: v } })),
  fc
    .oneof(fc.integer({ min: -100, max: -1 }), fc.double({ min: 0.1, max: 50, noNaN: true }).filter((n) => !Number.isInteger(n)))
    .map((v) => ({ ...validSection(), result: { ...validSection().result, cushionCount: v } })),
  fc
    .double({ min: -1e6, max: -1e-3, noNaN: true })
    .map((v) => ({ ...validSection(), result: { ...validSection().result, duration: v } })),
  fc
    .string({ minLength: 1 })
    .filter((s) => !['noObjectBall', 'noSecondBall', 'fewCushions'].includes(s))
    .map((v) => ({ ...validSection(), result: { ...validSection().result, reason: v } })),
)

// Anything that is not an object (and not null/undefined, which mean "no section").
const nonObject = fc.oneof(
  fc.string(),
  fc.double(),
  fc.integer(),
  fc.boolean(),
  fc.array(fc.anything(), { maxLength: 4 }),
)

describe('parseSimulationSection invalid input', () => {
  // Feature: sketcher-2d-simulation, Property 20: Invalid sections are rejected without errors
  // **Validates: Requirements 12.6**
  it('rejects broken sections with a reason and never throws', () => {
    fc.assert(
      fc.property(brokenSection, (value) => {
        const out = parseSimulationSection(value)
        expect(out.kind).toBe('invalid')
        expect(typeof out.reason).toBe('string')
        expect(out.reason.length).toBeGreaterThan(0)
      }),
      { numRuns: 200 },
    )
  })

  // Feature: sketcher-2d-simulation, Property 20: Invalid sections are rejected without errors
  // **Validates: Requirements 12.6**
  it('rejects non-object values without throwing', () => {
    fc.assert(
      fc.property(nonObject, (value) => {
        const out = parseSimulationSection(value)
        expect(out.kind).toBe('invalid')
        expect(typeof out.reason).toBe('string')
      }),
      { numRuns: 100 },
    )
  })

  it('accepts the valid base section (generator sanity check)', () => {
    expect(parseSimulationSection(validSection()).kind).toBe('ok')
  })
})
