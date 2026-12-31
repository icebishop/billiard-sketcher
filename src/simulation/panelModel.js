// Pure status-to-UI selectors for SimulationPanel (no React, no DOM).
import { SPEED, CLOTH_MM } from './constants.js'
import { PLAYBACK_SPEEDS } from './playback.js'
import { MESSAGES } from './messages.js'
import { strokeRange } from './stroke.js'

/** Default control values shown by the panel. */
export const PANEL_DEFAULTS = Object.freeze({
  speed: SPEED.default,
  speedMin: SPEED.min,
  speedMax: SPEED.max,
  speedStep: SPEED.step,
  stroke: 'follow',
  cueBall: 'white',
  playbackSpeed: 1,
  playbackSpeeds: PLAYBACK_SPEEDS,
})

/** Speed slider model for a stroke: { min, max, step }. */
export function speedSliderModel(stroke) {
  const { min, max, step } = strokeRange(stroke)
  return { min, max, step }
}
/** Stroke selector model: one entry per stroke, with the active one marked, plus the description. */
export function strokeModel(stroke) {
  const current = stroke === 'held' ? 'held' : 'follow'
  return {
    options: Object.entries(MESSAGES.strokeOptions).map(([value, label]) => ({ value, label, active: value === current })),
    description: MESSAGES.strokeDescriptions[current],
  }
}
/** Format a number with a Spanish decimal comma. */
export function formatNumber(value, digits = 1) {
  const n = Number.isFinite(value) ? value : 0
  return n.toFixed(digits).replace('.', ',')
}

/** "3,0 m/s" */
export function speedText(speed) {
  return `${formatNumber(speed)} ${MESSAGES.unitSpeed}`
}

/** "1,5 s" */
export function secondsText(seconds) {
  return `${formatNumber(seconds)} ${MESSAGES.unitSeconds}`
}

/** "t / duración" text, e.g. "1,2 s / 6,4 s". */
export function timeText(time, duration) {
  return `${secondsText(time)} / ${secondsText(duration)}`
}

/** Button state and status label for a kernel status. */
export function simulateButtonModel(status) {
  switch (status) {
    case 'loading':
      return { label: MESSAGES.loading, disabled: true, showRetry: false }
    case 'running':
      return { label: MESSAGES.running, disabled: true, showRetry: false }
    case 'error':
      return { label: MESSAGES.simulate, disabled: false, showRetry: true }
    default:
      return { label: MESSAGES.simulate, disabled: false, showRetry: false }
  }
}

/** Spanish reason text for an invalid carom, or null when valid. */
export function reasonText(judgement) {
  if (!judgement || judgement.valid || !judgement.reason) return null
  if (judgement.reason === 'fewCushions') {
    return MESSAGES.fewCushions(judgement.cushionCount ?? 0)
  }
  return MESSAGES.reasons[judgement.reason] ?? null
}

/** "Desviación compensada: 0,8°", or null when there is no compensation. */
export function squirtText(squirtDeg) {
  if (!Number.isFinite(squirtDeg) || squirtDeg === 0) return null
  return `${MESSAGES.squirtCompensated}: ${formatNumber(Math.abs(squirtDeg))}°`
}
/** Result block text: judgement, cushions, duration, reason, stale label. */
export function resultModel(result, stale = false) {
  if (!result) return null
  const { judgement, duration } = result
  return {
    judgementText: judgement.valid ? MESSAGES.valid : MESSAGES.invalid,
    valid: judgement.valid,
    cushionsText: `${MESSAGES.cushions}: ${judgement.cushionCount}`,
    durationText: `${MESSAGES.duration}: ${secondsText(duration)}`,
    reasonText: reasonText(judgement),
    staleText: stale ? MESSAGES.stale : null,
    squirtText: squirtText(result.squirtDeg),
  }
}

/** Spanish text for a hook/client error `{ code, message?, names? }`. */
export function errorText(error) {
  if (!error) return null
  const entry = MESSAGES.errors[error.code]
  if (typeof entry === 'function') return entry(error.names ?? [])
  return entry ?? error.message ?? MESSAGES.errors.unknown
}

/** Replay row state. */
export function playbackModel({ playing, time, duration, speed }) {
  return {
    playLabel: playing ? MESSAGES.pause : MESSAGES.play,
    timeText: timeText(time, duration),
    sliderMax: duration,
    speeds: PLAYBACK_SPEEDS.map((s) => ({ value: s, label: `${s}x`, active: s === speed })),
  }
}

/** Kernel version line, or null when unknown. */
export function kernelVersionText(version) {
  return version ? `${MESSAGES.kernelVersion}: ${version}` : null
}

/** Convert-to-line button state: disabled with a hint when the ball moves less than 1 mm. */
export function convertModel(result, ball) {
  const path = result?.paths?.[ball]
  let len = 0
  if (path) {
    for (let i = 2; i < path.length; i += 2) {
      len += Math.hypot((path[i] - path[i - 2]) * CLOTH_MM.w, (path[i + 1] - path[i - 1]) * CLOTH_MM.h)
    }
  }
  const disabled = !path || len < 1
  return { label: MESSAGES.convertToLine, disabled, hint: disabled ? MESSAGES.convertHint : null }
}

/** "Guardar MP4" button state: needs a result, not stale, and no export running. */
export function saveVideoModel({ result, stale, exporting }) {
  const disabled = !result || Boolean(stale) || Boolean(exporting)
  return { label: MESSAGES.saveVideo, disabled, hint: result && stale ? MESSAGES.saveVideoStaleHint : null }
}
