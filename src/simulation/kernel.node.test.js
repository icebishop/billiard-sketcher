// Node kernel test: loads the vendored wasm kernel from disk and checks its identity,
// the carom table, and one recorded three-cushion shot. Requirement 13.4.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { init } from '../vendor/openbilliards/pool-sdk/index.js'
import * as glue from '../vendor/openbilliards/pool-wasm/pool_wasm.js'
import { KERNEL_BUILD, PINNED_KERNEL_VERSION } from '../vendor/openbilliards/manifest.js'
import { BALL_RADIUS_M, CAROM_EQUIPMENT, SIM_SEED } from './constants.js'
import { normalizeEvents } from './events.js'
import { judgeShot } from './judge.js'
import { runShot } from './kernelRunner.js'
import { parseSimulationSection, toSimulationSection } from './serialize.js'
import { buildKernelInput, buildSetup } from './setup.js'

const WASM_URL = new URL('../vendor/openbilliards/pool-wasm/pool_wasm_bg.wasm', import.meta.url)

// Recorded with this kernel build: white cue ball, 6 m/s, manual aim 130 degrees, no spin.
const SHOT_SETUP = buildSetup({
  cueBall: 'white',
  balls: {
    white: { x: 0.25, y: 0.3 },
    yellow: { x: 0.75, y: 0.7 },
    red: { x: 0.3, y: 0.75 },
  },
  speed: 6,
  aim: { mode: 'manual', angleDeg: 130 },
  strike: 0,
  spin: { x: 0, y: 0 },
})
const EXPECTED_EVENTS = [
  'Strike:0',
  'BallLinearCushion:0',
  'BallLinearCushion:0',
  'BallLinearCushion:0',
  'BallBall:0-2',
  'Transition:0',
  'Transition:2',
  'BallLinearCushion:2',
  'BallBall:0-1',
  'Transition:2',
  'Transition:0',
  'Transition:1',
  'BallLinearCushion:0',
  'BallLinearCushion:1',
  'Transition:0',
  'BallLinearCushion:0',
  'Transition:1',
  'Transition:0',
  'BallLinearCushion:1',
  'BallLinearCushion:2',
  'Transition:1',
  'Transition:2',
  'BallLinearCushion:0',
  'Transition:0',
  'Transition:2',
  'Transition:1',
  'Transition:0',
  'Rest',
]
const EXPECTED_DURATION = 8.273745358169254

const describeEvent = (e) =>
  e.b1 !== undefined
    ? `${e.kind}:${e.b1}-${e.b2}`
    : e.ball !== undefined
      ? `${e.kind}:${e.ball}`
      : e.kind

describe('vendored kernel in Node', () => {
  let engine
  let wasmBytes

  beforeAll(async () => {
    wasmBytes = readFileSync(WASM_URL)
    engine = await init(glue, wasmBytes)
  })

  // **Validates: Requirements 13.3**
  it('matches the pinned build hash and version', () => {
    const hash = createHash('sha256').update(wasmBytes).digest('hex')
    expect(hash.slice(0, KERNEL_BUILD.length)).toBe(KERNEL_BUILD)
    expect(engine.version()).toBe(PINNED_KERNEL_VERSION)
  })

  // **Validates: Requirements 2.5**
  it('provides the 1.42 x 2.84 carom table with 4 linear cushions and no pockets', () => {
    const { system } = engine.caromStart(true, SIM_SEED, CAROM_EQUIPMENT)
    const { table } = system
    expect(system.equipment.table_id).toBe('umb_carom_284')
    expect(table.width).toBeCloseTo(1.42, 9)
    expect(table.length).toBeCloseTo(2.84, 9)
    expect(table.linear).toHaveLength(4)
    expect(table.circular).toHaveLength(0)
    expect(table.pockets).toHaveLength(0)
    for (const ball of system.balls) expect(ball.params.r).toBe(BALL_RADIUS_M)
  })

  // **Validates: Requirements 13.4, 6.2**
  it('reproduces the recorded three-cushion shot', () => {
    const result = runShot(engine, buildKernelInput(SHOT_SETUP))
    expect(result.version).toBe(PINNED_KERNEL_VERSION)
    expect(result.events.map(describeEvent)).toEqual(EXPECTED_EVENTS)
    expect(Math.abs(result.duration - EXPECTED_DURATION)).toBeLessThan(1e-6)
    const judgement = judgeShot(normalizeEvents(result.events))
    expect(judgement.valid).toBe(true)
    expect(judgement.cushionCount).toBe(3)
    expect(judgement.reason).toBeNull()
  })

  // **Validates: Requirements 12.8**
  it('gives the same judgement after a saved section round trip and a new kernel run', () => {
    const first = runShot(engine, buildKernelInput(SHOT_SETUP))
    const judgement = judgeShot(normalizeEvents(first.events))
    const section = toSimulationSection(SHOT_SETUP, {
      judgement,
      duration: first.duration,
      kernelVersion: first.version,
      kernelBuild: KERNEL_BUILD,
    })
    const parsed = parseSimulationSection(JSON.parse(JSON.stringify(section)))
    expect(parsed.kind).toBe('ok')
    expect(parsed.saved.kernelVersion).toBe(PINNED_KERNEL_VERSION)
    expect(parsed.saved.kernelBuild).toBe(KERNEL_BUILD)

    // The balls come from the diagram, not from the section.
    const restored = buildSetup({ ...parsed.setup, balls: SHOT_SETUP.balls })
    const second = runShot(engine, buildKernelInput(restored))
    const judgement2 = judgeShot(normalizeEvents(second.events))
    expect(judgement2).toEqual(judgement)
    expect(judgement2.valid).toBe(parsed.saved.result.valid)
    expect(judgement2.cushionCount).toBe(parsed.saved.result.cushionCount)
    expect(Math.abs(second.duration - parsed.saved.result.duration)).toBeLessThan(1e-6)
  })
})
