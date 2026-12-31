import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createSimulationController } from './simulationController.js'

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
    fail: false,
    async run() {
      client.calls++
      if (client.fail) throw Object.assign(new Error('boom'), { code: 'load' })
      return fakeKernel()
    },
  }
  return client
}

async function runned() {
  const client = makeClient()
  const ctrl = createSimulationController({ client })
  await ctrl.simulate()
  return { client, ctrl }
}

const snap = (ctrl) => ctrl.getSnapshot()

// The playback store schedules frames; the node test environment has no animation frames.
beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())

describe('simulationController', () => {
  it('is not stale right after a run', async () => {
    const { ctrl } = await runned()
    expect(snap(ctrl).result).not.toBeNull()
    expect(snap(ctrl).stale).toBe(false)
  })

  it('is not stale before any run', () => {
    const ctrl = createSimulationController({ client: makeClient() })
    expect(snap(ctrl).stale).toBe(false)
  })

  const changes = {
    speed: (c) => c.setSpeed(5),
    aim: (c) => c.setAim({ mode: 'manual', angleDeg: 12 }),
    'cue ball': (c) => c.setCueBall('yellow'),
    strike: (c) => c.setInputs({ strike: 0.3 }),
    spin: (c) => c.setInputs({ spin: { x: 0.2, y: -0.1 } }),
    'ball moved': (c) =>
      c.setInputs({
        balls: { ...snap(c).setup.balls, red: { x: 0.8, y: 0.4 } },
      }),
  }

  for (const [name, change] of Object.entries(changes)) {
    it(`marks the result stale after a ${name} change`, async () => {
      const { ctrl } = await runned()
      const before = snap(ctrl).result
      change(ctrl)
      expect(snap(ctrl).stale).toBe(true)
      expect(snap(ctrl).result).toBe(before)
    })
  }

  it('stroke change that keeps the speed does not mark stale', async () => {
    const { ctrl } = await runned()
    ctrl.setStroke('held') // 3 m/s is inside the held range
    expect(snap(ctrl).stroke).toBe('held')
    expect(snap(ctrl).speed).toBe(3)
    expect(snap(ctrl).stale).toBe(false)
  })
  it('stroke change that lowers the speed marks stale; setSpeed clamps to the stroke range', async () => {
    const { ctrl } = await runned()
    ctrl.setSpeed(6)
    ctrl.setStroke('held')
    expect(snap(ctrl).speed).toBe(3)
    ctrl.setSpeed(9)
    expect(snap(ctrl).speed).toBe(3)
    ctrl.setStroke('follow')
    ctrl.setSpeed(9)
    expect(snap(ctrl).speed).toBe(9)
    ctrl.setStroke('held')
    expect(snap(ctrl).speed).toBe(3)
    expect(snap(ctrl).stale).toBe(false) // result still has speed 3
    ctrl.setStroke('follow')
    ctrl.setSpeed(8)
    await ctrl.simulate()
    ctrl.setStroke('held')
    expect(snap(ctrl).stale).toBe(true)
  })
  it('is not stale again when the control returns to its previous value', async () => {
    const { ctrl } = await runned()
    ctrl.setSpeed(5)
    expect(snap(ctrl).stale).toBe(true)
    ctrl.setSpeed(3)
    expect(snap(ctrl).stale).toBe(false)
  })

  it('replaces a stale result with a new one that matches the setup', async () => {
    const { ctrl } = await runned()
    const old = snap(ctrl).result
    ctrl.setSpeed(5)
    expect(snap(ctrl).stale).toBe(true)
    const next = await ctrl.simulate()
    expect(next).not.toBeNull()
    expect(snap(ctrl).result).toBe(next)
    expect(next).not.toBe(old)
    expect(next.setup.speed).toBe(5)
    expect(snap(ctrl).stale).toBe(false)
  })

  it('keeps the previous result and setup when a run fails', async () => {
    const { client, ctrl } = await runned()
    const old = snap(ctrl).result
    ctrl.setSpeed(5)
    client.fail = true
    const out = await ctrl.simulate()
    expect(out).toBeNull()
    const s = snap(ctrl)
    expect(s.status).toBe('error')
    expect(s.error.code).toBe('load')
    expect(s.result).toBe(old)
    expect(s.result.setup.speed).toBe(3)
    expect(s.stale).toBe(true)
  })

  it('does not change the diagram balls when a run fails', async () => {
    const { client, ctrl } = await runned()
    const balls = snap(ctrl).setup.balls
    client.fail = true
    await ctrl.simulate()
    expect(snap(ctrl).setup.balls).toEqual(balls)
  })
})

describe('line target (Requirement 14)', () => {
  const line = [{ x: 0.25, y: 0.5 }, { x: 0.8, y: 0.5 }]
  it('falls back to automatic aim without a qualifying line and still simulates', async () => {
    const client = makeClient()
    const ctrl = createSimulationController({ client })
    ctrl.setUseLine(true)
    expect(snap(ctrl).noLine).toBe(true)
    expect(await ctrl.simulate()).not.toBeNull()
    expect(snap(ctrl).error).toBeNull()
    expect(client.calls).toBe(1)
    ctrl.setSelectedLine([{ x: 0.1, y: 0.1 }])
    expect(snap(ctrl).noLine).toBe(true)
  })
  it('picks the target, marks stale on change, and manual aim ignores it', async () => {
    const { ctrl } = await runned()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine(line)
    expect(snap(ctrl).setup.aim.lineTarget).toBe('yellow')
    await ctrl.simulate()
    expect(snap(ctrl).stale).toBe(false)
    ctrl.setSelectedLine([{ x: 0.25, y: 0.5 }, { x: 0.8, y: 0.5 }])
    ctrl.setInputs({ balls: { white: { x: 0.25, y: 0.5 }, yellow: { x: 0.5, y: 0.1 }, red: { x: 0.75, y: 0.5 } } })
    expect(snap(ctrl).setup.aim.lineTarget).toBe('red')
    expect(snap(ctrl).stale).toBe(true)
    ctrl.setAim({ mode: 'manual', angleDeg: 10 })
    expect(snap(ctrl).setup.aim.lineTarget).toBeNull()
    expect(snap(ctrl).noLine).toBe(false)
  })
})
describe('cushion-first line (Requirements 14.13-14.16)', () => {
  const up = [{ x: 0.25, y: 0.5 }, { x: 0.25, y: 0.1 }]
  it('exposes cushionFirst, uses the line angle, ignores contact, and marks stale on target change', async () => {
    const { ctrl } = await runned()
    ctrl.setUseLine(true)
    ctrl.setSelectedLine(up)
    let s = snap(ctrl)
    expect(s.lineUsable).toBe(true)
    expect(s.lineTarget).toBeNull()
    expect(s.cushionFirst).toBe(true)
    expect(s.noLine).toBe(false)
    expect(s.setup.aim.lineAimDeg).toBeCloseTo(90, 6)
    expect(s.setup.aim.angleDeg).toBeCloseTo(90, 6)
    await ctrl.simulate()
    expect(snap(ctrl).stale).toBe(false)
    ctrl.setInputs({ strike: 0.5 })
    expect(snap(ctrl).stale).toBe(false)
    ctrl.setSelectedLine([{ x: 0.25, y: 0.5 }, { x: 0.8, y: 0.5 }])
    s = snap(ctrl)
    expect(s.cushionFirst).toBe(false)
    expect(s.lineTarget).toBe('yellow')
    expect(s.stale).toBe(true)
  })
})

describe('compensateSquirt control (Requirement 16)', () => {
  it('defaults to true, goes to the kernel, and a change marks the result stale', async () => {
    const inputs = []
    const client = { async run(input) { inputs.push(input); return fakeKernel() } }
    const ctrl = createSimulationController({ client })
    expect(snap(ctrl).compensateSquirt).toBe(true)
    expect(snap(ctrl).setup.compensateSquirt).toBe(true)
    await ctrl.simulate()
    expect(inputs[0].compensateSquirt).toBe(true)
    expect(snap(ctrl).stale).toBe(false)
    ctrl.setCompensateSquirt(false)
    expect(snap(ctrl).compensateSquirt).toBe(false)
    expect(snap(ctrl).stale).toBe(true)
    await ctrl.simulate()
    expect(inputs[1].compensateSquirt).toBe(false)
  })
  it('saves the option and restores it; an older file restores as false', async () => {
    const { ctrl } = await runned()
    ctrl.setCompensateSquirt(false)
    await ctrl.simulate()
    const section = JSON.parse(JSON.stringify(ctrl.toSection()))
    expect(section.compensateSquirt).toBe(false)
    const other = createSimulationController({ client: makeClient() })
    await other.restore({ ...section, compensateSquirt: true })
    expect(snap(other).compensateSquirt).toBe(true)
    delete section.compensateSquirt
    const old = createSimulationController({ client: makeClient() })
    await old.restore(section)
    expect(snap(old).compensateSquirt).toBe(false)
  })
})
