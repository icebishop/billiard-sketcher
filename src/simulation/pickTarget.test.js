import { describe, it, expect } from 'vitest'
import { pickTargetFromLine, deriveAim } from './aim.js'

const balls = (o = {}) => ({
  white: { x: 0.2, y: 0.5 },
  yellow: { x: 0.5, y: 0.5 },
  red: { x: 0.8, y: 0.5 },
  ...o,
})
const line = [{ x: 0.2, y: 0.5 }, { x: 0.3, y: 0.5 }]

describe('pickTargetFromLine', () => {
  it('is not usable with fewer than 2 points or a zero-length first segment', () => {
    const none = { usable: false, target: null, aimDeg: null, lineContact: null }
    expect(pickTargetFromLine([], balls(), 'white')).toEqual(none)
    expect(pickTargetFromLine(undefined, balls(), 'white')).toEqual(none)
    expect(pickTargetFromLine([line[0], { ...line[0] }, { x: 1, y: 1 }], balls(), 'white')).toEqual(none)
  })

  it('picks the first ball along the ray, never the cue', () => {
    const r = pickTargetFromLine(line, balls(), 'white')
    expect(r.usable).toBe(true)
    expect(r.target).toBe('yellow')
    expect(r.aimDeg).toBeCloseTo(0, 9)
    expect(r.lineContact).toBeCloseTo(0, 9)
  })

  it('returns a null target and null contact when the ray hits no ball (cushion first)', () => {
    const r = pickTargetFromLine([line[0], { x: 0.2, y: 0.4 }], balls(), 'white')
    expect(r).toMatchObject({ usable: true, target: null, lineContact: null })
    expect(r.aimDeg).toBeCloseTo(90, 9)
  })

  it('ignores balls behind the cue and misses beyond 2R', () => {
    const b = balls({ yellow: { x: 0.1, y: 0.5 }, red: { x: 0.8, y: 0.5 + 0.07 } })
    expect(pickTargetFromLine(line, b, 'white').target).toBeNull()
  })

  it('reproduces the line angle through deriveAim with lineContact', () => {
    const b = balls({ yellow: { x: 0.5, y: 0.5 + 0.02 } })
    const r = pickTargetFromLine(line, b, 'white')
    expect(r.target).toBe('yellow')
    expect(Math.abs(r.lineContact)).toBeLessThan(0.98)
    expect(deriveAim({ cue: b.white, target: b.yellow, contact: r.lineContact })).toBeCloseTo(r.aimDeg, 6)
  })
})
