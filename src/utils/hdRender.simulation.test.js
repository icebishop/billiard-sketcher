import { describe, expect, it } from 'vitest'
import { renderDiagramToCanvas } from './hdRender.js'
import { DEFAULT_COLORS } from '../simulation/drawOverlay.js'

// Recording mock 2D context. It keeps the current path like a real canvas:
// beginPath() clears it, arc/rect/roundRect/moveTo/lineTo add to it, and
// fill/stroke/clip are logged with the style and the path they paint.
function makeRecordingCtx() {
  const log = []
  const props = {}
  let path = []
  const grad = { addColorStop() {} }
  const PATH_OPS = ['arc', 'rect', 'roundRect', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'ellipse', 'closePath']
  const handler = {
    get(_t, name) {
      if (name in props) return props[name]
      if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => grad
      if (name === 'measureText') return () => ({ width: 10 })
      return (...args) => {
        if (name === 'beginPath') path = []
        else if (PATH_OPS.includes(name)) path.push({ name, args })
        log.push({ name, args, fillStyle: props.fillStyle, strokeStyle: props.strokeStyle, path: [...path] })
      }
    },
    set(_t, name, value) {
      props[name] = value
      return true
    },
  }
  return { ctx: new Proxy({}, handler), log }
}

// White and yellow stay away from the strike card; red ends at the bottom left,
// like the red ball in the user video.
function makeResult() {
  return {
    times: Float64Array.from([0, 1, 2]),
    duration: 2,
    paths: {
      white: Float64Array.from([0.1, 0.1, 0.5, 0.1, 0.5, 0.5]),
      yellow: Float64Array.from([0.2, 0.8, 0.2, 0.8, 0.2, 0.8]),
      red: Float64Array.from([0.1, 0.9, 0.3, 0.9, 0.3, 0.7]),
    },
  }
}

const WIDTH = 1920
const HEIGHT = 1066

function render({ simulation, strikeMode = false }) {
  const { ctx, log } = makeRecordingCtx()
  const canvas = { getContext: () => ctx, width: 0, height: 0 }
  renderDiagramToCanvas({ canvas, width: WIDTH, height: HEIGHT, strikeMode, showHeader: true, simulation })
  return log
}

const BALL_LABELS = ['1', '2', '3']
const labelCalls = (log) => log.filter((c) => c.name === 'fillText' && BALL_LABELS.includes(c.args[0]))

// Table ball arcs only: the radius renderDiagramToCanvas derives for the table balls.
// The strike widget balls (larger) and its tip dot (smaller) have other radii.
const TABLE_BALL_R = Math.max(6 * ((WIDTH - WIDTH * (175 / 3190) * 2) / 801), (WIDTH - WIDTH * (175 / 3190) * 2) * (30.75 / 2840))
const isBallArc = (op) => op.name === 'arc' && Math.abs(op.args[2] - TABLE_BALL_R) < 0.5

describe('renderDiagramToCanvas with a fresh simulation (movie export)', () => {
  const fresh = { result: makeResult(), time: 1, stale: false }

  it('draws no diagram balls: no ball labels and no gradient-filled ball arcs', () => {
    const log = render({ simulation: fresh })
    expect(labelCalls(log)).toEqual([])
    const gradientBallFills = log.filter(
      (c) => c.name === 'fill' && typeof c.fillStyle !== 'string' && c.path.some(isBallArc),
    )
    expect(gradientBallFills).toEqual([])
  })

  it('draws exactly three moving balls, with the white, yellow and red overlay fills', () => {
    const log = render({ simulation: fresh })
    const ballFills = log.filter((c) => c.name === 'fill' && c.path.some(isBallArc)).map((c) => c.fillStyle)
    expect(ballFills).toEqual([DEFAULT_COLORS.white.fill, DEFAULT_COLORS.yellow.fill, DEFAULT_COLORS.red.fill])
  })

  it('with the strike widget on, no later fill or stroke repaints a moving ball', () => {
    const log = render({ simulation: fresh, strikeMode: true })
    const fills = log.filter((c) => c.name === 'fill' && c.path.some(isBallArc)).map((c) => c.fillStyle)
    // Each ball arc is filled once, with its own color (the card fill must not reuse the red ball path).
    expect(fills).toEqual([DEFAULT_COLORS.white.fill, DEFAULT_COLORS.yellow.fill, DEFAULT_COLORS.red.fill])
    const cardOps = log.filter(
      (c) => ['fill', 'stroke', 'clip'].includes(c.name) && c.path.some((op) => op.name === 'roundRect'),
    )
    expect(cardOps.length).toBeGreaterThan(0)
    for (const op of cardOps) expect(op.path.some(isBallArc)).toBe(false)
  })
})

describe('renderDiagramToCanvas without simulation (PNG / HD screenshot)', () => {
  it('still draws the three diagram balls', () => {
    const log = render({ simulation: null })
    expect(labelCalls(log).map((c) => c.args[0])).toEqual(BALL_LABELS)
  })
  it('with strikeMode on, the red diagram ball is filled only by its gradient, never by the card color', () => {
    const log = render({ simulation: null, strikeMode: true })
    const ballOps = log.filter(
      (c) => ['fill', 'stroke', 'clip'].includes(c.name) && c.path.some(isBallArc),
    )
    expect(ballOps.length).toBeGreaterThan(0)
    // No ball arc shares a path with the strike card roundRect.
    expect(ballOps.some((c) => c.path.some((op) => op.name === 'roundRect'))).toBe(false)
    // Ball arc fills use gradients only (card color is a plain string).
    const fills = ballOps.filter((c) => c.name === 'fill')
    expect(fills.length).toBe(3)
    for (const f of fills) expect(typeof f.fillStyle).not.toBe('string')
  })
})
