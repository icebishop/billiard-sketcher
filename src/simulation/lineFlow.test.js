import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createSimulationController } from './simulationController.js'
import { CLOTH_MM } from './constants.js'

function fakeKernel() {
  return {
    version: 'fake',
    duration: 1,
    times: [0, 1],
    positions: [
      [0.1, 0.1, 0.2, 0.2],
      [0.3, 0.3, 0.3, 0.3],
      [0.5, 0.5, 0.5, 0.5],
    ],
    events: [],
  }
}

function makeClient() {
  const client = {
    calls: 0,
    async run() {
      client.calls++
      return fakeKernel()
    },
  }
  return client
}

const BALLS = {
  white: { x: 0.25, y: 0.5 },
  yellow: { x: 0.6, y: 0.2 },
  red: { x: 0.6, y: 0.8 },
}
const TO_RED = [
  { x: 0.25, y: 0.5 },
  { x: 0.6, y: 0.8 },
]
const TO_YELLOW = [
  { x: 0.25, y: 0.5 },
  { x: 0.6, y: 0.2 },
]

function setup() {
  const client = makeClient()
  const ctrl = createSimulationController({ client })
  ctrl.setInputs({ balls: BALLS })
  return { client, ctrl }
}
const snap = (ctrl) => ctrl.getSnapshot()

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())

describe('controller line flow', () => {
  it('falls back to automatic aim when no line is selected (14.6)', async () => {
    const { client, ctrl } = setup()
    ctrl.setUseLine(true)
    expect(snap(ctrl).noLine).toBe(true)
    expect(await ctrl.simulate()).not.toBeNull()
    expect(snap(ctrl).error).toBeNull()
    expect(snap(ctrl).lineTarget).toBeNull()
    expect(client.calls).toBe(1)
  })

  it('falls back to automatic aim for a one-point line (14.6)', async () => {
    const { client, ctrl } = setup()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine([{ x: 0.25, y: 0.5 }])
    expect(snap(ctrl).noLine).toBe(true)
    expect(await ctrl.simulate()).not.toBeNull()
    expect(snap(ctrl).error).toBeNull()
    expect(snap(ctrl).lineTarget).toBeNull()
    expect(client.calls).toBe(1)
  })

  it('falls back to automatic aim for a zero-length first segment (14.7)', async () => {
    const { client, ctrl } = setup()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine([
      { x: 0.25, y: 0.5 },
      { x: 0.25, y: 0.5 },
    ])
    expect(snap(ctrl).noLine).toBe(true)
    expect(await ctrl.simulate()).not.toBeNull()
    expect(snap(ctrl).error).toBeNull()
    expect(snap(ctrl).lineTarget).toBeNull()
    expect(client.calls).toBe(1)
  })

  it('runs with the line target when the line is usable (14.6)', async () => {
    const { client, ctrl } = setup()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine(TO_RED)
    expect(snap(ctrl).noLine).toBe(false)
    const run = await ctrl.simulate()
    expect(run).not.toBeNull()
    expect(client.calls).toBe(1)
    expect(snap(ctrl).setup.aim.lineTarget).toBe('red')
  })

  it('marks the result stale when the line moves to another ball (14.8)', async () => {
    const { ctrl } = setup()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine(TO_RED)
    await ctrl.simulate()
    expect(snap(ctrl).stale).toBe(false)
    ctrl.setSelectedLine(TO_YELLOW)
    expect(snap(ctrl).setup.aim.lineTarget).toBe('yellow')
    expect(snap(ctrl).stale).toBe(true)
  })

  it('marks the result stale when the option changes (14.8)', async () => {
    const { ctrl } = setup()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine(TO_RED)
    await ctrl.simulate()
    ctrl.setUseLine(false)
    expect(snap(ctrl).stale).toBe(true)
  })

  it('ignores the line in manual aim (14.9)', async () => {
    const { client, ctrl } = setup()
    ctrl.setUseLine(true)
    ctrl.setAim({ mode: 'manual', angleDeg: 30 })
    expect(snap(ctrl).noLine).toBe(false)
    expect(snap(ctrl).setup.aim.lineTarget ?? null).toBeNull()
    expect(await ctrl.simulate()).not.toBeNull()
    expect(client.calls).toBe(1)
    const key = snap(ctrl).result.key
    ctrl.setSelectedLine(TO_YELLOW)
    expect(snap(ctrl).result.key).toBe(key)
    expect(snap(ctrl).stale).toBe(false)
  })

  it('keeps useLine and lineTarget through toSection and restore (14.11)', async () => {
    const { ctrl } = setup()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine(TO_YELLOW)
    await ctrl.simulate()
    const section = JSON.parse(JSON.stringify(ctrl.toSection()))
    expect(section.aim.useLine).toBe(true)
    expect(section.aim.lineTarget).toBe('yellow')

    const other = setup()
    await other.ctrl.restore(section, BALLS)
    const s = snap(other.ctrl)
    expect(s.useLine).toBe(true)
    expect(s.setup.aim.lineTarget).toBe('yellow')
    expect(s.noLine).toBe(false)
    expect(s.result).not.toBeNull()
    expect(s.stale).toBe(false)
  })
  // Image case: white (0.29, 0.58), first segment straight down to the bottom cushion.
  const IMAGE_BALLS = {
    white: { x: 0.29, y: 0.58 },
    yellow: { x: 0.7, y: 0.3 },
    red: { x: 0.8, y: 0.7 },
  }
  const TO_CUSHION = [
    { x: 0.29, y: 0.58 },
    { x: 0.29, y: 0.97 },
  ]
  function imageSetup() {
    const client = makeClient()
    const ctrl = createSimulationController({ client })
    ctrl.setInputs({ balls: IMAGE_BALLS })
    ctrl.setUseLine(true)
    return { client, ctrl }
  }
  it('is cushion first when yellow and red are away from the ray (14.13)', async () => {
    const { client, ctrl } = imageSetup()
    ctrl.setSelectedLine(TO_CUSHION)
    const s = snap(ctrl)
    expect(s.lineUsable).toBe(true)
    expect(s.cushionFirst).toBe(true)
    expect(s.lineTarget).toBeNull()
    expect(s.noLine).toBe(false)
    expect(s.setup.aim.lineTarget ?? null).toBeNull()
    const angle = (Math.atan2(-(0.97 - 0.58) * CLOTH_MM.h, 0) * 180) / Math.PI
    expect(s.setup.aim.angleDeg).toBeCloseTo(angle, 6)
    expect(s.setup.aim.lineAimDeg).toBeCloseTo(angle, 6)
    expect(await ctrl.simulate()).not.toBeNull()
    expect(client.calls).toBe(1)
  })
  it('targets red when the first segment goes to the red ball (14.2)', () => {
    const { ctrl } = imageSetup()
    ctrl.setSelectedLine([
      { x: 0.29, y: 0.58 },
      { x: 0.8, y: 0.7 },
    ])
    const s = snap(ctrl)
    expect(s.cushionFirst).toBe(false)
    expect(s.lineTarget).toBe('red')
    expect(s.setup.aim.lineTarget).toBe('red')
    expect(s.setup.aim.lineAimDeg ?? null).toBeNull()
  })
  it('marks the result stale when the target disappears (14.16)', async () => {
    const { ctrl } = imageSetup()
    ctrl.setSelectedLine([
      { x: 0.29, y: 0.58 },
      { x: 0.8, y: 0.7 },
    ])
    await ctrl.simulate()
    expect(snap(ctrl).stale).toBe(false)
    ctrl.setSelectedLine(TO_CUSHION)
    expect(snap(ctrl).cushionFirst).toBe(true)
    expect(snap(ctrl).stale).toBe(true)
  })
  it('keeps a cushion-first line through toSection and restore (14.11, 14.13)', async () => {
    const { ctrl } = imageSetup()
    ctrl.setSelectedLine(TO_CUSHION)
    await ctrl.simulate()
    const section = JSON.parse(JSON.stringify(ctrl.toSection()))
    expect(section.aim.useLine).toBe(true)
    expect(section.aim.lineTarget).toBeNull()
    expect(section.aim.lineAimDeg).toBeCloseTo(snap(ctrl).lineAimDeg, 9)
    const other = createSimulationController({ client: makeClient() })
    await other.restore(section, IMAGE_BALLS)
    const s = snap(other)
    expect(s.useLine).toBe(true)
    expect(s.cushionFirst).toBe(true)
    expect(s.noLine).toBe(false)
    expect(s.setup.aim.lineAimDeg).toBeCloseTo(section.aim.lineAimDeg, 9)
    expect(s.result).not.toBeNull()
    expect(s.stale).toBe(false)
  })
})
