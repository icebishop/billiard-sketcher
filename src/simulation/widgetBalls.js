// Pure helpers for the Toma/Efecto widget balls (no React, no DOM).

export const BALL_NAMES = ['white', 'yellow', 'red'];

// Colors copied from StrikePanel.jsx / TableCanvas.jsx (widget) for white and yellow,
// and from the canvas ball colors (step 7) for red.
// fill: [inner, middle, outer] gradient stops (middle stop at 58%).
export const BALL_STYLE = {
  white: {
    fill: ['#ffffff', '#dfe6ee', '#9aa7b6'],
    edge: 'rgba(203,213,225,0.75)',
    shadow: 'rgba(0,0,0,0.5)',
    label: '1',
    text: '#475569',
  },
  yellow: {
    fill: ['#fde68a', '#f5c518', '#c98a04'],
    edge: 'rgba(202,138,4,0.85)',
    shadow: 'rgba(0,0,0,0.5)',
    label: '2',
    text: '#78350f',
  },
  red: {
    fill: ['#fca5a5', '#dc2626', '#7f1d1d'],
    edge: '#991b1b',
    shadow: 'rgba(0,0,0,0.5)',
    label: '3',
    text: '#ffffff',
  },
};

/**
 * Which balls the widget shows.
 * - reference = cueBall (fixed ball with the spin marker).
 * - object = lineTarget when useLine && lineUsable and the target is an object ball.
 * - object = null for a cushion-first shot (useLine && lineUsable && lineTarget === null).
 * - otherwise the default: yellow for a white cue, white for a yellow cue.
 */
export function widgetBalls({ cueBall = 'white', lineTarget = null, useLine = false, lineUsable = false } = {}) {
  const reference = cueBall === 'yellow' ? 'yellow' : 'white';
  const fallback = reference === 'white' ? 'yellow' : 'white';
  if (useLine && lineUsable) {
    if (lineTarget === null || lineTarget === undefined) return { object: null, reference };
    if (BALL_NAMES.includes(lineTarget) && lineTarget !== reference) {
      return { object: lineTarget, reference };
    }
  }
  return { object: fallback, reference };
}
