import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createSimulationController } from './simulationController.js'
import { parseSimulationSection, withSimulation } from './serialize.js'
import { MESSAGES } from './messages.js'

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

function makeClient(failCode = null) {
  return {
    async run() {
      if (failCode) throw Object.assign(new Error('boom'), { code: failCode })
      return fakeKernel()
    },
  }
}

/** A valid saved section produced by a real run of the controller. */
async function savedSection() {
  const ctrl = createSimulationController({ client: makeClient() })
  await ctrl.simulate()
  return ctrl.toSection()
}

const snap = (ctrl) => ctrl.getSnapshot()

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())

describe('load flow', () => {
  it('shows the stored judgement without paths when the kernel cannot load', async () => {
    const section = await savedSection()
    expect(section).not.toBeNull()
    const ctrl = createSimulationController({ client: makeClient('load') })
    const setup = await ctrl.restore(section)
    expect(setup).not.toBeNull()
    const s = snap(ctrl)
    expect(s.result).toBeNull()
    expect(s.savedResult).toEqual(section.result)
    expect(s.warning).toBe(MESSAGES.loadWarnings.storedOnly)
  })

  it('ignores an invalid section with a warning and leaves the diagram loading', async () => {
    const ctrl = createSimulationController({ client: makeClient() })
    const balls = { white: { x: 0.2, y: 0.2 }, yellow: { x: 0.4, y: 0.4 }, red: { x: 0.6, y: 0.6 } }
    const diagram = { version: '1.0', balls, simulation: { schema: 99 } }
    const setup = await ctrl.restore(diagram.simulation, diagram.balls)
    expect(setup).toBeNull()
    expect(snap(ctrl).warning).toBe(MESSAGES.loadWarnings.invalidSection)
    expect(snap(ctrl).result).toBeNull()
    expect(diagram.balls).toBe(balls)
  })

  it('warns when the saved kernel version or build differs', async () => {
    const section = await savedSection()
    for (const patch of [{ kernelVersion: 'old' }, { kernelBuild: 'old-build' }]) {
      const ctrl = createSimulationController({ client: makeClient() })
      await ctrl.restore({ ...section, ...patch })
      expect(snap(ctrl).result).not.toBeNull()
      expect(snap(ctrl).warning).toBe(MESSAGES.loadWarnings.versionMismatch)
    }
  })

  it('does not warn when version and build match', async () => {
    const section = await savedSection()
    const ctrl = createSimulationController({ client: makeClient() })
    await ctrl.restore(section)
    expect(snap(ctrl).result).not.toBeNull()
    expect(snap(ctrl).warning).toBeNull()
  })

  it('treats a pre-feature diagram file without a simulation section as none', async () => {
    const diagram = { version: '1.0', balls: {}, lines: [] }
    expect(parseSimulationSection(diagram.simulation)).toEqual({ kind: 'none' })
    const ctrl = createSimulationController({ client: makeClient() })
    expect(await ctrl.restore(diagram.simulation)).toBeNull()
    expect(snap(ctrl).warning).toBeNull()
    expect(snap(ctrl).result).toBeNull()
    expect(snap(ctrl).savedResult).toBeNull()
    expect(withSimulation(diagram, ctrl.toSection())).toEqual(diagram)
  })
  it('restores an old section without lineAimDeg (14.11)', async () => {
    const section = await savedSection()
    delete section.aim.lineAimDeg
    const ctrl = createSimulationController({ client: makeClient() })
    expect(await ctrl.restore(section)).not.toBeNull()
    expect(snap(ctrl).result).not.toBeNull()
    expect(snap(ctrl).cushionFirst).toBe(false)
    expect(snap(ctrl).setup.aim.lineAimDeg ?? null).toBeNull()
  })
  it('ignores a section with a non-numeric lineAimDeg (14.11)', async () => {
    const section = await savedSection()
    const ctrl = createSimulationController({ client: makeClient() })
    expect(await ctrl.restore({ ...section, aim: { ...section.aim, lineAimDeg: 'x' } })).toBeNull()
    expect(snap(ctrl).warning).toBe(MESSAGES.loadWarnings.invalidSection)
  })
  it('restores a cushion-first section and runs without a selected line (14.13)', async () => {
    const section = await savedSection()
    section.aim = { ...section.aim, useLine: true, lineTarget: null, lineAimDeg: -90 }
    const ctrl = createSimulationController({ client: makeClient() })
    await ctrl.restore(section)
    const s = snap(ctrl)
    expect(s.cushionFirst).toBe(true)
    expect(s.setup.aim.lineAimDeg).toBe(-90)
    expect(s.result).not.toBeNull()
  })
})
