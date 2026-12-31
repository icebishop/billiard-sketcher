// Stroke type rules: each stroke limits the cue ball launch speed range.
import { STROKES } from './constants.js'

/** Returns the speed range of a stroke ('follow' | 'held'); unknown values use 'follow'. */
export function strokeRange(stroke) {
  return Object.hasOwn(STROKES, stroke) ? STROKES[stroke] : STROKES.follow
}

/**
 * Clamps `speed` to the range of `stroke`. A speed already inside is returned
 * unchanged; a non-finite or non-number speed becomes the stroke default.
 */
export function applyStroke(speed, stroke) {
  const range = strokeRange(stroke)
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return range.default
  if (speed < range.min) return range.min
  if (speed > range.max) return range.max
  return speed
}
