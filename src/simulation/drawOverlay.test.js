import { describe, expect, it } from 'vitest'
import { DEFAULT_COLORS, drawSimulationOverlay } from './drawOverlay.js'

// Recording mock context: logs method calls and the style state at each call.
function makeCtx() {
  const calls = []
  const state = { globalAlpha: 1, strokeStyle: '', fillStyle: '', lineWidth: 1, dash: [] }
  const ctx = {
    calls,
    set globalAlpha(v) {
      state.globalAlpha = v
    },
    get globalAlpha() {
      return state.globalAlpha
    },
    set strokeStyle(v) {
      state.strokeStyle = v
    },
    get strokeStyle() {
      return state.strokeStyle
    },
    set fillStyle(v) {
      state.fillStyle = v
    },
    get fillStyle() {
      return state.fillStyle
    },
    set lineWidth(v) {
      state.lineWidth = v
    },
    get lineWidth() {
      return state.lineWidth
    },
    set lineCap(_v) {},
    set lineJoin(_v) {},
    setLineDash(d) {
      state.dash = d
    },
  }
  for (const name of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo']) {
    ctx[name] = (...args) => calls.push({ name, args })
  }
  for (const name of ['stroke', 'fill', 'arc']) {
    ctx[name] = (...args) => calls.push({ name, args, ...state, dash: [...state.dash] })
  }
  return ctx
}

const times = Float64Array.from([0, 1, 2])
function makeResult() {
  return {
    times,
    duration: 2,
    paths: {
      white: Float64Array.from([0.1, 0.1, 0.5, 0.1, 0.5, 0.5]),
      yellow: Float64Array.from([0.2, 0.8, 0.2, 0.8, 0.2, 0.8]),
      red: Float64Array.from([0.9, 0.9, 0.7, 0.9, 0.7, 0.7]),
    },
  }
}

const toPx = (p) => ({ x: p.x * 100, y: p.y * 100 })
const base = { toPx, ballRadiusPx: 10, colors: undefined }

describe('drawSimulationOverlay', () => {
  it('draws nothing without a result', () => {
    const ctx = makeCtx()
    drawSimulationOverlay(ctx, { ...base, result: null, time: 0, stale: false })
    expect(ctx.calls).toHaveLength(0)
  })

  it('strokes each ball path with its own color when up to date', () => {
    const ctx = makeCtx()
    drawSimulationOverlay(ctx, { ...base, result: makeResult(), time: 0, stale: false })
    const strokes = ctx.calls.filter((c) => c.name === 'stroke')
    const styles = strokes.map((c) => c.strokeStyle)
    for (const ball of ['white', 'red']) {
      expect(styles).toContain(DEFAULT_COLORS[ball].path)
      expect(styles).toContain(DEFAULT_COLORS[ball].pathEdge)
    }
    // Full paths are solid and semi transparent.
    expect(strokes[0].dash).toEqual([])
    expect(strokes[0].globalAlpha).toBeCloseTo(0.35)
  })

  it('uses custom colors when given', () => {
    const ctx = makeCtx()
    drawSimulationOverlay(ctx, {
      ...base,
      colors: { white: { path: '#123456' } },
      result: makeResult(),
      time: 0,
      stale: false,
    })
    expect(ctx.calls.some((c) => c.name === 'stroke' && c.strokeStyle === '#123456')).toBe(true)
  })

  it('draws faded dashed paths and no balls when stale', () => {
    const ctx = makeCtx()
    drawSimulationOverlay(ctx, { ...base, result: makeResult(), time: 2, stale: true })
    const strokes = ctx.calls.filter((c) => c.name === 'stroke')
    expect(strokes.length).toBeGreaterThan(0)
    for (const s of strokes) {
      expect(s.globalAlpha).toBeLessThan(0.5)
      expect(s.dash.length).toBeGreaterThan(0)
    }
    expect(ctx.calls.some((c) => c.name === 'arc')).toBe(false)
    expect(ctx.calls.some((c) => c.name === 'fill')).toBe(false)
    // Balanced save/restore, and state is reset.
    expect(ctx.calls.filter((c) => c.name === 'save')).toHaveLength(1)
    expect(ctx.calls.filter((c) => c.name === 'restore')).toHaveLength(1)
  })

  it('draws the balls at their final positions at the end time', () => {
    const ctx = makeCtx()
    drawSimulationOverlay(ctx, { ...base, result: makeResult(), time: 2, stale: false })
    const arcs = ctx.calls.filter((c) => c.name === 'arc')
    expect(arcs).toHaveLength(3)
    expect(arcs.map((a) => [a.args[0], a.args[1]])).toEqual([
      [50, 50],
      [20, 80],
      [70, 70],
    ])
    for (const a of arcs) expect(a.args[2]).toBe(10)
    const fills = ctx.calls.filter((c) => c.name === 'fill')
    expect(fills.map((f) => f.fillStyle)).toEqual([
      DEFAULT_COLORS.white.fill,
      DEFAULT_COLORS.yellow.fill,
      DEFAULT_COLORS.red.fill,
    ])
  })

  it('draws the travelled part up to the end of the path at the end time', () => {
    const ctx = makeCtx()
    drawSimulationOverlay(ctx, { ...base, result: makeResult(), time: 2, stale: false })
    // Last lineTo of the white travelled path ends at the final white position.
    const lineTos = ctx.calls.filter((c) => c.name === 'lineTo').map((c) => c.args)
    expect(lineTos).toContainEqual([50, 50])
  })
})
