import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import {
  PLAYBACK_SPEEDS,
  initialPlaybackState,
  playbackReducer,
} from './playback.js'

// Feature: sketcher-2d-simulation, Property 13: Playback advances at the chosen rate and stops at the end
describe('Property 13: Playback advances at the chosen rate and stops at the end', () => {
  it('time = min(duration, speed * sum(steps)), monotonic, bounded, paused at the end', () => {
    // **Validates: Requirements 9.3, 9.6**
    fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: 60, noNaN: true }),
        fc.constantFrom(...PLAYBACK_SPEEDS),
        fc.array(fc.double({ min: 0, max: 5, noNaN: true }), {
          maxLength: 60,
        }),
        (duration, speed, steps) => {
          let state = playbackReducer(
            { ...initialPlaybackState, duration },
            { type: 'setSpeed', speed },
          )
          state = playbackReducer(state, { type: 'play' })
          let sum = 0
          let prev = state.time
          for (const dt of steps) {
            state = playbackReducer(state, { type: 'tick', dt })
            sum += dt
            expect(state.time).toBeGreaterThanOrEqual(prev)
            expect(state.time).toBeLessThanOrEqual(duration)
            if (state.time === duration) expect(state.playing).toBe(false)
            prev = state.time
          }
          expect(
            Math.abs(state.time - Math.min(duration, speed * sum)),
          ).toBeLessThanOrEqual(1e-9)
        },
      ),
      { numRuns: 100 },
    )
  })
})
