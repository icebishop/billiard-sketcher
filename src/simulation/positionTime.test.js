import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { PLAYBACK_SPEEDS, createPlaybackStore } from './playback.js'
import { sampleTimes, positionAt } from './sampling.js'

const BALLS = ['white', 'yellow', 'red']

const resultArb = fc
  .record({
    duration: fc.double({ min: 0.05, max: 10, noNaN: true }),
    coords: fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
      minLength: 600,
      maxLength: 600,
    }),
  })
  .map(({ duration, coords }) => {
    const times = sampleTimes([], duration)
    const n = times.length
    const paths = {}
    BALLS.forEach((b, k) => {
      const p = new Float64Array(n * 2)
      for (let i = 0; i < 2 * n; i++) p[i] = coords[(k * 200 + i) % coords.length]
      paths[b] = p
    })
    return { times, paths, duration }
  })

// A store whose requestAnimationFrame never fires: ticks are dispatched by hand.
const makeStore = () =>
  createPlaybackStore({ now: () => 0, raf: () => 1, caf: () => {} })

// Feature: sketcher-2d-simulation, Property 14: Ball positions depend only on time
describe('Property 14: Ball positions depend only on time', () => {
  it('positionAt(result, store time) is the same after play ticks as after a seek', () => {
    // **Validates: Requirements 9.5, 9.9**
    fc.assert(
      fc.property(
        resultArb,
        fc.constantFrom(...PLAYBACK_SPEEDS),
        fc.array(fc.double({ min: 0, max: 2, noNaN: true }), { maxLength: 40 }),
        (result, speed, steps) => {
          const played = makeStore()
          played.load(result.duration)
          played.dispatch({ type: 'setSpeed', speed })
          played.dispatch({ type: 'play' })
          for (const dt of steps) played.dispatch({ type: 'tick', dt })
          const time = played.getState().time
          const viaPlay = positionAt(result, time)

          const seeked = makeStore()
          seeked.load(result.duration)
          seeked.dispatch({ type: 'seek', time })
          const viaSeek = positionAt(result, seeked.getState().time)

          expect(seeked.getState().time).toBe(time)
          expect(viaSeek).toEqual(viaPlay)
        },
      ),
      { numRuns: 100 },
    )
  })
})
