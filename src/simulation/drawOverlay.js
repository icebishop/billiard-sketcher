import { positionAt, pathPrefix } from './sampling.js'

const BALLS = ['white', 'yellow', 'red']

export const DEFAULT_COLORS = {
  white: { fill: '#f8fafc', outline: '#1e293b', path: '#f8fafc', pathEdge: '#1e293b' },
  yellow: { fill: '#facc15', outline: '#1e293b', path: '#facc15', pathEdge: '#1e293b' },
  red: { fill: '#ef4444', outline: '#1e293b', path: '#ef4444', pathEdge: '#1e293b' },
}

function colorFor(colors, ball) {
  return { ...DEFAULT_COLORS[ball], ...(colors && colors[ball]) }
}

function tracePath(ctx, toPx, points) {
  ctx.beginPath()
  for (let i = 0; i < points.length; i++) {
    const p = toPx(points[i])
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
}

function fullPoints(result, ball) {
  const path = result.paths[ball]
  const points = []
  for (let i = 0; i + 1 < path.length; i += 2) points.push({ x: path[i], y: path[i + 1] })
  return points
}

/**
 * Draws the simulation overlay.
 * toPx({x, y}) maps a normalized point to canvas pixels ({x, y}).
 * Order: full paths, travelled part, balls. When stale, only faded dashed paths.
 */
export function drawSimulationOverlay(ctx, { toPx, result, time, stale, ballRadiusPx, colors }) {
  if (!result) return
  const lineWidth = Math.max(1.5, ballRadiusPx * 0.25)

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // 1. Full paths.
  for (const ball of BALLS) {
    const points = fullPoints(result, ball)
    if (points.length < 2) continue
    const c = colorFor(colors, ball)
    tracePath(ctx, toPx, points)
    if (stale) {
      ctx.globalAlpha = 0.3
      ctx.setLineDash([lineWidth * 3, lineWidth * 3])
      ctx.strokeStyle = c.path
      ctx.lineWidth = lineWidth
      ctx.stroke()
    } else {
      ctx.globalAlpha = 0.35
      ctx.setLineDash([])
      ctx.strokeStyle = c.pathEdge
      ctx.lineWidth = lineWidth + 1
      ctx.stroke()
      ctx.strokeStyle = c.path
      ctx.lineWidth = lineWidth
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  if (stale) {
    ctx.restore()
    return
  }

  // 2. Travelled part, stronger stroke.
  for (const ball of BALLS) {
    const points = pathPrefix(result, ball, time)
    if (points.length < 2) continue
    const c = colorFor(colors, ball)
    tracePath(ctx, toPx, points)
    ctx.strokeStyle = c.pathEdge
    ctx.lineWidth = lineWidth + 2
    ctx.stroke()
    tracePath(ctx, toPx, points)
    ctx.strokeStyle = c.path
    ctx.lineWidth = lineWidth + 1
    ctx.stroke()
  }

  // 3. Balls at the current time.
  const positions = positionAt(result, time)
  for (const ball of BALLS) {
    const c = colorFor(colors, ball)
    const p = toPx(positions[ball])
    ctx.beginPath()
    ctx.arc(p.x, p.y, ballRadiusPx, 0, Math.PI * 2)
    ctx.fillStyle = c.fill
    ctx.fill()
    ctx.lineWidth = Math.max(1, ballRadiusPx * 0.12)
    ctx.strokeStyle = c.outline
    ctx.stroke()
  }

  ctx.restore()
}
