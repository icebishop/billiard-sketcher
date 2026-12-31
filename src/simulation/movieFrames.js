/* movieFrames.js — simulation times for each output frame of the movie export. */

/**
 * Returns the simulation time (seconds) of every output frame.
 * K = ceil(duration * fps / speed); times[k] = min(k * speed / fps, duration), k = 0..K.
 * The last frame is clamped to `duration`.
 */
export function simulationFrameTimes(duration, speed, fps = 30) {
  if (
    !Number.isFinite(duration) || duration < 0 ||
    !Number.isFinite(speed) || speed <= 0 ||
    !Number.isFinite(fps) || fps <= 0
  ) {
    return [0];
  }
  const K = Math.ceil((duration * fps) / speed);
  const times = new Array(K + 1);
  for (let k = 0; k <= K; k++) {
    times[k] = Math.min((k * speed) / fps, duration);
  }
  return times;
}
