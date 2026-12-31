import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { buildSetup, setupKey, buildKernelInput } from './setup.js'

const num = (min, max) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true })
const point = fc.record({ x: num(0, 1), y: num(0, 1) })

const cushionFirstSetup = fc.record({
  cueBall: fc.constantFrom('white', 'yellow'),
  balls: fc.record({ white: point, yellow: point, red: point }),
  speed: num(0.5, 10),
  aim: fc.record({
    mode: fc.constant('auto'),
    angleDeg: num(-360, 360),
    lineTarget: fc.constant(null),
    lineAimDeg: num(-360, 360),
  }),
  spin: fc.record({ x: num(-0.8, 0.8), y: num(-0.8, 0.8) }),
})

describe('cushion-first shots', () => {
  // Feature: sketcher-2d-simulation, Property 26: Contact value is ignored when there is no target
  // **Validates: Requirements 14.13, 14.15**
  it('ignores the contact value when there is no target', () => {
    fc.assert(
      fc.property(cushionFirstSetup, num(-1, 1), num(-1, 1), (raw, s1, s2) => {
        const a = buildSetup({ ...raw, strike: s1 })
        const b = buildSetup({ ...raw, strike: s2 })
        expect(setupKey(a)).toBe(setupKey(b))
        expect(buildKernelInput(a).phi).toBe(buildKernelInput(b).phi)
      }),
      { numRuns: 100 },
    )
  })
})
