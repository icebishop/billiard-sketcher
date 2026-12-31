// Regression 19: the simulation ignores the first segment and aims at the yellow ball.
//
// ROOT CAUSE (task 19.1): cause (a). `useLine` defaults to false (simulationController.js,
// `controls.useLine: false`), and currentLine() returns "none" while it is off, so a drawn and
// auto-selected line is never read. The default pairing (assignBalls with no lineTarget) aims
// white -> yellow. Nothing else is wrong: with the option ticked the angle follows the line.
// Evidence (Playwright on `vite preview`, default layout white 1 / yellow 2 / red 3):
//   - default line white->red present, option off:      "Ángulo calculado 80,4°" (toward yellow)
//   - line clicked/selected, option still off, Simular:  80,4°, widget target yellow
//   - same line, option ticked:                          7,4° (= first-segment angle), red target
//   - polyline drawn with the Línea tool (auto-selected by finishCurrentLine, so lineState.selectedLine
//     and setSelectedLine are fine): option unticked, angle 80,4°.
// Ruled out: (b) the line reaches the controller; (c) pickTargetFromLine is right; (d) no restored
// state; (e) buildKernelInput honors lineTarget; (f) the contact sync is fine.
import { describe, it, expect } from 'vitest'
import { createSimulationController } from './simulationController.js'
import { buildKernelInput } from './setup.js'

const BALLS = {
  white: { x: 0.29, y: 0.58 },
  yellow: { x: 0.29, y: 0.5 },
  red: { x: 0.71, y: 0.5 },
}
const A_TO_RED = [
  { x: 0.29, y: 0.58 },
  { x: 0.71, y: 0.5 },
  { x: 0.945, y: 0 },
]

describe('a drawn line is used without ticking the option (14.1)', () => {
  it('aims at the red ball along segment A with default controls', () => {
    const ctrl = createSimulationController({ client: { async run() { return null } } })
    ctrl.setInputs({ balls: BALLS })
    ctrl.setSelectedLine(A_TO_RED)
    const s = ctrl.getSnapshot()
    expect(s.useLine).toBe(true) // on by default (14.1)
    expect(s.setup.aim.lineTarget).toBe('red')
    const input = buildKernelInput(s.setup)
    expect(input.balls[1].id).toBeDefined()
    // first segment angle, screen counter-clockwise (y up), in mm space (2840 x 1420)
    const expected = (Math.atan2(0.08 * 1420, 0.42 * 2840) * 180) / Math.PI
    expect(s.setup.aim.angleDeg).toBeCloseTo(expected, 0)
  })
})
describe('automatic line choice (14.2, 14.6)', () => {
  const mk = () => {
    const ctrl = createSimulationController({ client: { async run() { return null } } })
    ctrl.setInputs({ balls: BALLS })
    return ctrl
  }
  const FAR = [{ x: 0.6, y: 0.2 }, { x: 0.7, y: 0.2 }]
  it('uses the most recent line starting at the cue ball when the selected one does not', () => {
    const ctrl = mk()
    ctrl.setLines([A_TO_RED, FAR])
    ctrl.setSelectedLine(FAR)
    expect(ctrl.getSnapshot().setup.aim.lineTarget).toBe('red')
  })
  it('falls back to automatic aim (yellow) when no line starts at the cue ball', () => {
    const ctrl = mk()
    ctrl.setLines([FAR])
    ctrl.setSelectedLine(FAR)
    const s = ctrl.getSnapshot()
    expect(s.setup.aim.lineTarget).toBeNull()
    expect(s.noLine).toBe(true)
  })
  it('unticking the option restores the old behavior', () => {
    const ctrl = mk()
    ctrl.setSelectedLine(A_TO_RED)
    ctrl.setUseLine(false)
    expect(ctrl.getSnapshot().setup.aim.lineTarget).toBeNull()
  })
})
// Found in 19.3: buildResult named the kernel paths with the default roles (target = yellow),
// so with a red target the playback drew the red and yellow paths swapped.
describe('result paths follow the line target (19.3)', () => {
  it('names kernel ball 1 (the target) as red when the line aims at red', async () => {
    const { buildResult } = await import('./sampling.js')
    const ctrl = createSimulationController({ client: { async run() { return null } } })
    ctrl.setInputs({ balls: BALLS })
    ctrl.setSelectedLine(A_TO_RED)
    const setup = ctrl.getSnapshot().setup
    const input = buildKernelInput(setup)
    const times = Float64Array.from([0, 1])
    const positions = input.balls.map((b) => Float64Array.from([b.x, b.y, b.x, b.y]))
    const r = buildResult({ setup, kernel: { times, positions, events: [], duration: 1 }, version: 't', build: 't' })
    expect(r.paths.red[0]).toBeCloseTo(BALLS.red.x, 6)
    expect(r.paths.red[1]).toBeCloseTo(BALLS.red.y, 6)
    expect(r.paths.yellow[0]).toBeCloseTo(BALLS.yellow.x, 6)
  })
})
