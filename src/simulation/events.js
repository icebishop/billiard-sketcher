// Normalizes raw kernel events (as produced by kernelRunner) into a small, stable shape.
// Raw input: { t, kind, ball, b1, b2 }.
// Output: { t, type: 'ballBall' | 'cushion' | 'rest' | 'other', ball?, a?, b? }.

export function normalizeEvents(rawEvents) {
  if (!Array.isArray(rawEvents)) return []
  return rawEvents.map((ev) => {
    const t = ev?.t
    switch (ev?.kind) {
      case 'BallBall':
        return { t, type: 'ballBall', a: ev.b1, b: ev.b2 }
      case 'BallLinearCushion':
      case 'BallCircularCushion':
        return { t, type: 'cushion', ball: ev.ball }
      case 'Rest':
        return { t, type: 'rest' }
      default:
        return { t, type: 'other' }
    }
  })
}
