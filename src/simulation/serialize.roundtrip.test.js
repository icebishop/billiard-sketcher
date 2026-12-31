import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { toSimulationSection, parseSimulationSection } from './serialize.js'

// `+ 0` turns -0 into 0, because JSON does not keep the sign of zero.
const num = (min, max) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true }).map((v) => v + 0)

const spinArb = fc
  .record({ x: num(-0.8, 0.8), y: num(-0.8, 0.8) })
  .filter((s) => Math.hypot(s.x, s.y) <= 0.8)

const setupArb = fc.record({
  cueBall: fc.constantFrom('white', 'yellow'),
  stroke: fc.constantFrom('follow', 'held'),
  speed: num(0.5, 3),
  aim: fc.record({
    mode: fc.constantFrom('auto', 'manual'),
    angleDeg: num(-360, 360),
    useLine: fc.boolean(),
    lineTarget: fc.constantFrom(null, 'white', 'yellow', 'red'),
    lineAimDeg: fc.option(num(-360, 360), { nil: null }),
  }),
  strike: num(-1, 1),
  spin: spinArb,
  compensateSquirt: fc.boolean(),
})

const resultArb = fc.record({
  judgement: fc.record({
    valid: fc.boolean(),
    cushionCount: fc.integer({ min: 0, max: 50 }),
    reason: fc.constantFrom(null, 'noObjectBall', 'noSecondBall', 'fewCushions'),
  }),
  duration: num(0, 120),
  kernelVersion: fc.string(),
  kernelBuild: fc.string(),
})

describe('simulation section round trip', () => {
  // Feature: sketcher-2d-simulation, Property 19: Simulation section round trip
  // **Validates: Requirements 12.1, 12.8**
  it('parse(JSON(toSection(setup, result))) returns ok with the same setup and summary', () => {
    fc.assert(
      fc.property(setupArb, resultArb, (setup, result) => {
        const section = toSimulationSection(setup, result)
        const parsed = parseSimulationSection(JSON.parse(JSON.stringify(section)))
        expect(parsed.kind).toBe('ok')
        expect(parsed.setup).toEqual(setup)
        expect(parsed.setup).not.toHaveProperty('balls')
        expect(parsed.saved).toEqual({
          result: {
            valid: result.judgement.valid,
            cushionCount: result.judgement.cushionCount,
            duration: result.duration,
            reason: result.judgement.reason,
          },
          kernelVersion: result.kernelVersion,
          kernelBuild: result.kernelBuild,
        })
      }),
      { numRuns: 100 },
    )
  })
  // **Validates: Requirements 14.11**
  it('parses a section without useLine and lineTarget as useLine false, lineTarget null', () => {
    const section = toSimulationSection(
      { cueBall: 'white', speed: 3, aim: { mode: 'auto', angleDeg: 1 }, strike: 0, spin: { x: 0, y: 0 } },
      { judgement: { valid: true, cushionCount: 3, reason: null }, duration: 1, kernelVersion: 'v', kernelBuild: 'b' },
    )
    delete section.aim.useLine
    delete section.aim.lineTarget
    const parsed = parseSimulationSection(section)
    expect(parsed.kind).toBe('ok')
    expect(parsed.setup.aim).toEqual({ mode: 'auto', angleDeg: 1, useLine: false, lineTarget: null, lineAimDeg: null })
  })

  // **Validates: Requirements 16.7, 16.8**
  it('parses a missing compensateSquirt as false and keeps a saved value', () => {
    const base = { cueBall: 'white', speed: 3, aim: { mode: 'auto', angleDeg: 1 }, strike: 0, spin: { x: 0, y: 0 } }
    const res = { judgement: { valid: true, cushionCount: 3, reason: null }, duration: 1, kernelVersion: 'v', kernelBuild: 'b' }
    const section = JSON.parse(JSON.stringify(toSimulationSection({ ...base, compensateSquirt: true }, res)))
    expect(section.compensateSquirt).toBe(true)
    expect(parseSimulationSection(section).setup.compensateSquirt).toBe(true)
    delete section.compensateSquirt
    expect(parseSimulationSection(section).setup.compensateSquirt).toBe(false)
  })
  // **Validates: Requirements 14.13, 14.16**
  it('keeps lineAimDeg and parses a missing one as null', () => {
    const base = { cueBall: 'white', speed: 3, strike: 0, spin: { x: 0, y: 0 } }
    const res = { judgement: { valid: true, cushionCount: 3, reason: null }, duration: 1, kernelVersion: 'v', kernelBuild: 'b' }
    const aim = { mode: 'auto', angleDeg: 1, useLine: true, lineTarget: null, lineAimDeg: -123.5 }
    const section = JSON.parse(JSON.stringify(toSimulationSection({ ...base, aim }, res)))
    expect(parseSimulationSection(section).setup.aim.lineAimDeg).toBe(-123.5)
    delete section.aim.lineAimDeg
    expect(parseSimulationSection(section).setup.aim.lineAimDeg).toBeNull()
  })
})
