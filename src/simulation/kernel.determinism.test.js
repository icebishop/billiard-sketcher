// Property test: the kernel run is deterministic and never mutates the setup.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { init } from '../vendor/openbilliards/pool-sdk/index.js'
import * as glue from '../vendor/openbilliards/pool-wasm/pool_wasm.js'
import { validateBalls } from './ballsCheck.js'
import { runShot } from './kernelRunner.js'
import { buildKernelInput, buildSetup } from './setup.js'

const WASM_URL = new URL('../vendor/openbilliards/pool-wasm/pool_wasm_bg.wasm', import.meta.url)

const num = (min, max) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true })
const point = fc.record({ x: num(0.05, 0.95), y: num(0.05, 0.95) })

// Valid setups: balls inside the cloth and not overlapping.
const setupArb = fc
  .record({
    cueBall: fc.constantFrom('white', 'yellow'),
    balls: fc.record({ white: point, yellow: point, red: point }),
    speed: num(0.5, 10),
    aim: fc.record({ mode: fc.constantFrom('auto', 'manual'), angleDeg: num(-360, 360) }),
    strike: num(-0.98, 0.98),
    spin: fc.record({ x: num(-0.8, 0.8), y: num(-0.8, 0.8) }),
  })
  .filter((s) => validateBalls(s.balls).ok)

const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o)) deepFreeze(v)
  }
  return o
}

describe('kernel determinism', () => {
  let engine
  beforeAll(async () => {
    engine = await init(glue, readFileSync(WASM_URL))
  })

  // Feature: sketcher-2d-simulation, Property 8: Determinism and no mutation
  // **Validates: Requirements 5.7, 5.8**
  it(
    'gives equal results for equal setups and leaves the setup unchanged',
    () => {
      fc.assert(
        fc.property(setupArb, (raw) => {
          const setup = deepFreeze(buildSetup(raw))
          const before = JSON.stringify(setup)
          const first = runShot(engine, buildKernelInput(setup))
          const second = runShot(engine, buildKernelInput(setup))
          expect(second).toEqual(first)
          expect(JSON.stringify(setup)).toBe(before)
          expect(Object.isFrozen(setup)).toBe(true)
        }),
        { numRuns: 100 },
      )
    },
    300_000,
  )
})
