import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createSimulationController } from './simulationController.js'
import { widgetBalls } from './widgetBalls.js'

const client = { async run() { return { version: 'fake', duration: 1, times: [0, 1], positions: [], events: [] } } }
const BALLS = {
  white: { x: 0.25, y: 0.5 },
  yellow: { x: 0.6, y: 0.2 },
  red: { x: 0.6, y: 0.8 },
}
const TO_CUSHION = [{ x: 0.25, y: 0.5 }, { x: 0.25, y: 1 }]
const TO_RED = [{ x: 0.25, y: 0.5 }, { x: 0.6, y: 0.8 }]

function widgetFor(line) {
  const ctrl = createSimulationController({ client })
  ctrl.setInputs({ balls: BALLS })
  ctrl.setUseLine(true)
  ctrl.setSelectedLine(line)
  const s = ctrl.getSnapshot()
  return widgetBalls({ cueBall: s.cueBall, lineTarget: s.lineTarget, useLine: s.useLine, lineUsable: s.lineUsable })
}

describe('widget wiring from the controller snapshot', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})
  })
  afterEach(() => vi.unstubAllGlobals())

  it('gives object null when the first segment goes to a cushion (15.9, 15.10)', () => {
    expect(widgetFor(TO_CUSHION)).toEqual({ object: null, reference: 'white' })
  })

  it('gives object red when the first segment goes to the red ball (15.8)', () => {
    expect(widgetFor(TO_RED)).toEqual({ object: 'red', reference: 'white' })
  })
})
