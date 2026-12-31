import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { buildSetup, setupKey, buildKernelInput } from './setup.js'

const num = (min, max) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true })
const point = fc.record({ x: num(0, 1), y: num(0, 1) })

const rawSetup = fc.record({
  cueBall: fc.constantFrom('white', 'yellow'),
  balls: fc.record({ white: point, yellow: point, red: point }),
  speed: num(0.5, 10),
  aim: fc.record({ mode: fc.constantFrom('auto', 'manual'), angleDeg: num(-360, 360) }),
  strike: num(-1, 1),
  spin: fc.record({ x: num(-0.8, 0.8), y: num(-0.8, 0.8) }),
  compensateSquirt: fc.boolean(),
})

const clone = (s) => JSON.parse(JSON.stringify(s))

// Each mutator returns a copy with exactly one field changed, using a value `v`
// that is different from the current one.
const mutators = [
  ['cueBall', (s) => (s.cueBall = s.cueBall === 'white' ? 'yellow' : 'white')],
  ...['white', 'yellow', 'red'].flatMap((n) =>
    ['x', 'y'].map((c) => [`balls.${n}.${c}`, (s, v) => (s.balls[n][c] = v)]),
  ),
  ['speed', (s, v) => (s.speed = v)],
  ['aim.mode', (s) => (s.aim.mode = s.aim.mode === 'auto' ? 'manual' : 'auto')],
  ['aim.angleDeg', (s, v) => (s.aim.angleDeg = v)],
  ['strike', (s, v) => (s.strike = v)],
  ['spin.x', (s, v) => (s.spin.x = v)],
  ['spin.y', (s, v) => (s.spin.y = v)],
  ['compensateSquirt', (s) => (s.compensateSquirt = !s.compensateSquirt)],
]

const changeCase = fc.record({
  raw: rawSetup,
  index: fc.nat({ max: mutators.length - 1 }),
  v: num(-400, 400),
})

describe('setupKey', () => {
  // Feature: sketcher-2d-simulation, Property 12: Setup key detects every change
  // **Validates: Requirements 8.1, 8.2**
  it('is equal for deep copies', () => {
    fc.assert(
      fc.property(rawSetup, (raw) => {
        const a = buildSetup(clone(raw))
        const b = buildSetup(clone(raw))
        expect(setupKey(a)).toBe(setupKey(b))
      }),
      { numRuns: 100 },
    )
  })

  // Feature: sketcher-2d-simulation, Property 12: Setup key detects every change
  // **Validates: Requirements 8.1, 8.2**
  it('differs after any single change', () => {
    fc.assert(
      fc.property(changeCase, ({ raw, index, v }) => {
        const [, mutate] = mutators[index]
        const changed = clone(raw)
        const before = clone(raw)
        mutate(changed, v)
        // Skip the case where the new value equals the old one numerically.
        fc.pre(JSON.stringify(changed) !== JSON.stringify(before))
        fc.pre(!Object.is(v, -0))
        expect(setupKey(buildSetup(changed))).not.toBe(setupKey(buildSetup(before)))
      }),
      { numRuns: 200 },
    )
  })
})
describe('compensateSquirt in the setup', () => {
  // **Validates: Requirements 16.1, 16.7**
  const base = {
    cueBall: 'white',
    balls: { white: { x: 0.2, y: 0.5 }, yellow: { x: 0.5, y: 0.5 }, red: { x: 0.8, y: 0.5 } },
    speed: 3,
    aim: { mode: 'manual', angleDeg: 10 },
    strike: 0,
    spin: { x: 0.3, y: 0 },
  }
  it('defaults to true and reaches the kernel input', () => {
    expect(buildSetup(base).compensateSquirt).toBe(true)
    expect(buildKernelInput(buildSetup(base)).compensateSquirt).toBe(true)
    expect(buildKernelInput(buildSetup({ ...base, compensateSquirt: false })).compensateSquirt).toBe(false)
  })
})
describe('cushion-first setup', () => {
  const base = {
    cueBall: 'white',
    balls: { white: { x: 0.2, y: 0.5 }, yellow: { x: 0.5, y: 0.5 }, red: { x: 0.8, y: 0.5 } },
    speed: 3,
    spin: { x: 0, y: 0 },
  }
  const make = (aim, strike) => buildSetup({ ...base, aim, strike })
  it('ignores strike in the key and uses lineAimDeg for phi', () => {
    const aim = { mode: 'auto', angleDeg: 90, lineTarget: null, lineAimDeg: 90 }
    expect(setupKey(make(aim, 0.1))).toBe(setupKey(make(aim, -0.6)))
    expect(buildKernelInput(make(aim, 0.5)).phi).toBeCloseTo(buildKernelInput(make(aim, -0.5)).phi, 12)
    const manual = make({ ...aim, mode: 'manual', angleDeg: 30 }, 0)
    expect(buildKernelInput(manual).phi).not.toBeCloseTo(buildKernelInput(make(aim, 0)).phi, 3)
  })
  it('keeps strike in the key when there is no line angle', () => {
    const aim = { mode: 'auto', angleDeg: 0, lineTarget: null }
    expect(setupKey(make(aim, 0.1))).not.toBe(setupKey(make(aim, 0.2)))
  })
})
