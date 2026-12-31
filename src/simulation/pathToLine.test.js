import { describe, it, expect } from 'vitest'
import { pathToLine } from './simplify.js'

// Requirement 10.5
const path = [
  { x: 0, y: 0 },
  { x: 0.5, y: 0.2 },
  { x: 1, y: 0 },
]

describe('pathToLine defaults', () => {
  const line = pathToLine(path, { id: 'white' })

  it('uses solid style, width 2, cyan color and no arrow', () => {
    expect(line.style).toBe('solid')
    expect(line.width).toBe(2)
    expect(line.color).toBe('#06b6d4')
    expect(line.isArrow).toBe(false)
  })

  it('builds the id as line-<timestamp>-<ball>', () => {
    expect(line.id).toMatch(/^line-\d+-white$/)
  })

  it('keeps at least 2 points, even for a straight path', () => {
    const straight = pathToLine(
      [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 1, y: 0 }],
      { id: 'red' },
    )
    expect(straight.points.length).toBeGreaterThanOrEqual(2)
    expect(line.points.length).toBeGreaterThanOrEqual(2)
  })
})
