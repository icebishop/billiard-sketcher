// Shared constants for the 2D shot simulation.

/** Playing cloth size in millimeters. */
export const CLOTH_MM = { w: 2840, h: 1420 }
/** Ball radius in meters (30.75 mm, same as the Sketcher). */
export const BALL_RADIUS_M = 0.03075
/** Cue ball launch speed range in m/s. */
export const SPEED = { min: 0.5, max: 10, step: 0.1, default: 3 }
/** Speed range per stroke type: `follow` (alargado) and `held` (sostenido). */
export const STROKES = Object.freeze({
  follow: Object.freeze({ min: 0.5, max: 10, step: 0.1, default: 3 }),
  held: Object.freeze({ min: 0.5, max: 3, step: 0.1, default: 1.5 }),
})
/** Kernel limit for v0 in m/s. */
export const KERNEL_V0_MAX = 15
/** Simulation timeout in milliseconds. */
export const TIMEOUT_MS = 10_000
/** Uniform sample step in seconds. */
export const SAMPLE_DT = 1 / 120
/** Frame rate of the movie export. */
export const MOVIE_FPS = 30
/** Seed passed to the kernel scenario. */
export const SIM_SEED = 1
/** Path simplification tolerance in millimeters. */
export const SIMPLIFY_EPSILON_MM = 1
/** Kernel overlap tolerance in meters. */
export const EPS_KISS = 1e-6
/** Kernel equipment ids (keys match the SDK `EquipmentIds` type). */
export const CAROM_EQUIPMENT = Object.freeze({
  table_id: 'umb_carom_284',
  cloth_id: 'carom_worsted_heated',
  ballset_id: 'carom',
  cue_id: 'carom_conical',
  cushion_model_id: 'han2005_default',
})
