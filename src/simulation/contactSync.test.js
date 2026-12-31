import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createSimulationController } from './simulationController.js'
import { buildKernelInput } from './setup.js'
import { phiToScreenAngle } from './mapping.js'
import { CLOTH_MM } from './constants.js'

function fakeClient() {
  return {
    async run() {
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
    },
  }
}

// Image case layout: white to red first, then segments B, C, D.
const BALLS = {
  white: { x: 0.29, y: 0.58 },
  yellow: { x: 0.7, y: 0.3 },
  red: { x: 0.8, y: 0.7 },
}
const WHITE = BALLS.white
const RED = BALLS.red
const TO_RED = [WHITE, RED]
const TO_RED_SHIFTED = [WHITE, { x: 0.8, y: 0.72 }]
const TO_CUSHION = [WHITE, { x: 0.29, y: 0.97 }]

/** Screen angle (degrees, y up, mm space) of the first segment of a line. */
const lineAngle = (pts) =>
  (Math.atan2(-(pts[1].y - pts[0].y) * CLOTH_MM.h, (pts[1].x - pts[0].x) * CLOTH_MM.w) * 180) / Math.PI
const launchAngle = (ctrl) => phiToScreenAngle(buildKernelInput(ctrl.getSnapshot().setup).phi)

function make() {
  const onContactFromLine = vi.fn()
  const ctrl = createSimulationController({ client: fakeClient(), onContactFromLine })
  ctrl.setInputs({ balls: BALLS })
  ctrl.setUseLine(true)
  return { ctrl, onContactFromLine }
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())

describe('line to slider sync and refinement', () => {
  it('a line to red calls the callback once; the launch angle equals the line angle (14.18)', () => {
    const { ctrl, onContactFromLine } = make()
    ctrl.setSelectedLine(TO_RED)
    expect(onContactFromLine).toHaveBeenCalledTimes(1)
    const contact = onContactFromLine.mock.calls[0][0]
    expect(Number.isFinite(contact)).toBe(true)
    expect(Math.abs(contact)).toBeLessThanOrEqual(0.98)
    ctrl.setInputs({ strike: contact }) // the app applies the contact
    expect(onContactFromLine).toHaveBeenCalledTimes(1)
    expect(launchAngle(ctrl)).toBeCloseTo(lineAngle(TO_RED), 4)
  })

  it('a slider change moves the angle and marks stale without a new callback (14.19)', async () => {
    const { ctrl, onContactFromLine } = make()
    ctrl.setSelectedLine(TO_RED)
    ctrl.setInputs({ strike: onContactFromLine.mock.calls[0][0] })
    await ctrl.simulate()
    expect(ctrl.getSnapshot().stale).toBe(false)
    const before = launchAngle(ctrl)
    ctrl.setInputs({ strike: 0.5 })
    expect(Math.abs(launchAngle(ctrl) - before)).toBeGreaterThan(0.1)
    expect(ctrl.getSnapshot().stale).toBe(true)
    expect(onContactFromLine).toHaveBeenCalledTimes(1)
  })

  it('moving the line calls the callback with the new contact (14.18)', () => {
    const { ctrl, onContactFromLine } = make()
    ctrl.setSelectedLine(TO_RED)
    ctrl.setInputs({ strike: 0.4 }) // user refinement
    ctrl.setSelectedLine(TO_RED_SHIFTED)
    expect(onContactFromLine).toHaveBeenCalledTimes(2)
    const [first, second] = onContactFromLine.mock.calls.map((c) => c[0])
    expect(second).not.toBeCloseTo(first, 6)
    ctrl.setInputs({ strike: second })
    expect(launchAngle(ctrl)).toBeCloseTo(lineAngle(TO_RED_SHIFTED), 4)
  })

  it('cushion first never calls the callback and ignores the slider (14.13)', () => {
    const { ctrl, onContactFromLine } = make()
    ctrl.setSelectedLine(TO_CUSHION)
    expect(ctrl.getSnapshot().cushionFirst).toBe(true)
    const angle = launchAngle(ctrl)
    expect(angle).toBeCloseTo(lineAngle(TO_CUSHION), 4)
    ctrl.setInputs({ strike: 0.7 })
    expect(launchAngle(ctrl)).toBeCloseTo(angle, 6)
    expect(onContactFromLine).not.toHaveBeenCalled()
  })

  it('first image case: white to red, then segments B, C, D (14.18)', () => {
    const { ctrl, onContactFromLine } = make()
    const B = { x: 0.9, y: 0.7 }
    const C = { x: 0.9, y: 0.2 }
    const D = { x: 0.3, y: 0.2 }
    ctrl.setSelectedLine([WHITE, RED, B, C, D])
    const s = ctrl.getSnapshot()
    expect(s.lineTarget).toBe('red')
    expect(s.cushionFirst).toBe(false)
    expect(onContactFromLine).toHaveBeenCalledTimes(1)
    ctrl.setInputs({ strike: onContactFromLine.mock.calls[0][0] })
    expect(launchAngle(ctrl)).toBeCloseTo(lineAngle(TO_RED), 4)
    // Editing only later segments leaves the aim and the callback count unchanged.
    ctrl.setSelectedLine([WHITE, RED, B, C, { x: 0.5, y: 0.1 }])
    expect(onContactFromLine).toHaveBeenCalledTimes(1)
    expect(launchAngle(ctrl)).toBeCloseTo(lineAngle(TO_RED), 4)
  })

  it('second image case: white to the bottom cushion (14.13)', async () => {
    const { ctrl, onContactFromLine } = make()
    ctrl.setSelectedLine(TO_CUSHION)
    const s = ctrl.getSnapshot()
    expect(s.cushionFirst).toBe(true)
    expect(s.lineTarget).toBeNull()
    expect(launchAngle(ctrl)).toBeCloseTo(-90, 4)
    expect(onContactFromLine).not.toHaveBeenCalled()
    expect(await ctrl.simulate()).not.toBeNull()
    expect(onContactFromLine).not.toHaveBeenCalled()
  })
})
