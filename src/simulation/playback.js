// Playback state: a pure reducer plus a small external store.

export const PLAYBACK_SPEEDS = Object.freeze([0.25, 0.5, 1])

export const initialPlaybackState = Object.freeze({
  time: 0,
  duration: 0,
  speed: 1,
  playing: false,
})

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

/**
 * @param {{time:number,duration:number,speed:number,playing:boolean}} state
 * @param {{type:string,time?:number,speed?:number,dt?:number}} action
 */
export function playbackReducer(state, action) {
  switch (action.type) {
    case 'play':
      // Pressing play at the end restarts from time 0.
      return {
        ...state,
        time: state.time >= state.duration ? 0 : state.time,
        playing: true,
      }
    case 'pause':
      return { ...state, playing: false }
    case 'seek': {
      if (!Number.isFinite(action.time)) return state
      return { ...state, time: clamp(action.time, 0, state.duration) }
    }
    case 'setSpeed':
      return PLAYBACK_SPEEDS.includes(action.speed)
        ? { ...state, speed: action.speed }
        : state
    case 'tick': {
      if (!state.playing || !Number.isFinite(action.dt) || action.dt < 0) {
        return state
      }
      const time = Math.min(state.duration, state.time + state.speed * action.dt)
      return { ...state, time, playing: time < state.duration }
    }
    default:
      return state
  }
}

/**
 * External store. requestAnimationFrame runs only while `playing` is true.
 * `now` returns milliseconds; `raf(cb)` returns a handle; `caf(handle)` cancels.
 */
export function createPlaybackStore({
  now = () => performance.now(),
  raf = (cb) => requestAnimationFrame(cb),
  caf = (h) => cancelAnimationFrame(h),
} = {}) {
  let state = initialPlaybackState
  let handle = null
  let last = 0
  const listeners = new Set()

  const emit = () => listeners.forEach((l) => l())

  function frame() {
    handle = null
    const t = now()
    const dt = Math.max(0, (t - last) / 1000)
    last = t
    set(playbackReducer(state, { type: 'tick', dt }))
  }

  function sync() {
    if (state.playing && handle === null) {
      last = now()
      handle = raf(frame)
    } else if (!state.playing && handle !== null) {
      caf(handle)
      handle = null
    }
  }

  function set(next) {
    if (next === state) return
    state = next
    sync()
    emit()
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispatch: (action) => set(playbackReducer(state, action)),
    /** Loads a new result: time 0, paused, speed kept. */
    load(duration) {
      set({
        ...state,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
        time: 0,
        playing: false,
      })
    },
    clear() {
      set({ ...initialPlaybackState, speed: state.speed })
    },
  }
}
