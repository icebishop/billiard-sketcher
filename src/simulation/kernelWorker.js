// Kernel Web Worker: initializes the vendored kernel once and runs shots on request.
// Messages:
//   main -> worker  { type: 'simulate', id, input }
//   worker -> main  { type: 'ready', version }
//                   { type: 'result', id, ...runShot output }  (includes squirtDeg)
//                   { type: 'error', id?, code, message }  (codes: load, version, kernel, wrongTable)
import { init } from '../vendor/openbilliards/pool-sdk/index.js'
import * as glue from '../vendor/openbilliards/pool-wasm/pool_wasm.js'
import { PINNED_KERNEL_VERSION } from '../vendor/openbilliards/manifest.js'
import { runShot } from './kernelRunner.js'

const errorMessage = (err) => String(err && err.message ? err.message : err)

/** Init once; resolves to { engine } or { failure: { code, message } }. */
const ready = (async () => {
  let engine
  try {
    engine = await init(glue)
  } catch (err) {
    const failure = { code: 'load', message: errorMessage(err) }
    self.postMessage({ type: 'error', ...failure })
    return { failure }
  }
  const version = engine.version()
  if (version !== PINNED_KERNEL_VERSION) {
    const failure = {
      code: 'version',
      message: `Kernel version ${version} does not match pinned ${PINNED_KERNEL_VERSION}`,
    }
    self.postMessage({ type: 'error', ...failure })
    return { failure }
  }
  self.postMessage({ type: 'ready', version })
  return { engine }
})()

self.onmessage = async (event) => {
  const msg = event.data
  if (!msg || msg.type !== 'simulate') return
  const { id, input } = msg
  const state = await ready
  if (state.failure) {
    self.postMessage({ type: 'error', id, ...state.failure })
    return
  }
  try {
    const result = runShot(state.engine, input)
    const transfer = [result.times.buffer, ...result.positions.map((p) => p.buffer)]
    self.postMessage({ type: 'result', id, ...result }, transfer)
  } catch (err) {
    const code = err && err.code === 'wrongTable' ? 'wrongTable' : 'kernel'
    self.postMessage({ type: 'error', id, code, message: errorMessage(err) })
  }
}
