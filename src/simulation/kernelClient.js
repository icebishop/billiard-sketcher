// Kernel client: owns the worker lifecycle for the simulation.
// - The worker is created lazily on the first run and reused afterwards.
// - Each request has a timeout. When it fires, the worker is terminated and a new
//   one is created on the next request.
// - After a load or version error the worker is disposed, so retry() starts clean.
// - status: 'idle' | 'loading' | 'running' | 'error', observable through subscribe.
import { PINNED_KERNEL_VERSION } from '../vendor/openbilliards/manifest.js'
import { TIMEOUT_MS } from './constants.js'

/** Default factory. The URL form lets Vite emit a separate worker chunk. */
export const defaultWorkerFactory = () =>
  new Worker(new URL('./kernelWorker.js', import.meta.url), { type: 'module' })

const makeError = (code, message) => {
  const err = new Error(message)
  err.code = code
  return err
}

/**
 * @param {{ createWorker?: () => Worker, timeoutMs?: number, expectedVersion?: string }} [options]
 */
export function createKernelClient(options = {}) {
  const {
    createWorker = defaultWorkerFactory,
    timeoutMs = TIMEOUT_MS,
    expectedVersion = PINNED_KERNEL_VERSION,
  } = options

  let status = 'idle'
  let lastError = null
  const listeners = new Set()
  let current = null // { worker, ready, isReady, resolveReady, rejectReady }
  let nextId = 1
  const pending = new Map() // id -> { resolve, reject, timer, session }

  const setStatus = (next) => {
    if (next === status) return
    status = next
    for (const fn of [...listeners]) fn(status)
  }

  const refreshStatus = () => {
    if (pending.size === 0) return
    setStatus(current && current.isReady ? 'running' : 'loading')
  }

  const settleAll = (session, err) => {
    for (const [id, p] of [...pending]) {
      if (p.session !== session) continue
      clearTimeout(p.timer)
      pending.delete(id)
      p.reject(err)
    }
  }

  /** Terminate the worker and drop all handlers. Pending requests must be settled by the caller. */
  const teardown = (session) => {
    if (!session) return
    session.worker.onmessage = null
    session.worker.onerror = null
    try {
      session.worker.terminate()
    } catch {
      // ignore: the worker is already gone
    }
    if (current === session) current = null
  }

  /** Load or version failure: dispose the worker and move to 'error'. */
  const failSession = (session, err) => {
    if (session.settled) return
    session.settled = true
    lastError = err
    teardown(session)
    session.rejectReady(err)
    settleAll(session, err)
    setStatus('error')
  }

  const onMessage = (session, msg) => {
    if (!msg || current !== session) return
    if (msg.type === 'ready') {
      if (msg.version !== expectedVersion) {
        failSession(
          session,
          makeError('version', `Kernel version ${msg.version} does not match pinned ${expectedVersion}`),
        )
        return
      }
      session.isReady = true
      session.resolveReady(msg.version)
      refreshStatus()
      if (pending.size === 0 && status === 'loading') setStatus('idle')
      return
    }
    if (msg.type === 'error') {
      if (msg.id == null || !pending.has(msg.id)) {
        // Init failure reported without a request id.
        if (!session.isReady) failSession(session, makeError(msg.code || 'load', msg.message))
        return
      }
      const p = pending.get(msg.id)
      if (!session.isReady || msg.code === 'load' || msg.code === 'version') {
        failSession(session, makeError(msg.code || 'load', msg.message))
        return
      }
      clearTimeout(p.timer)
      pending.delete(msg.id)
      lastError = makeError(msg.code || 'kernel', msg.message)
      p.reject(lastError)
      if (pending.size === 0) setStatus('idle')
      return
    }
    if (msg.type === 'result') {
      const p = pending.get(msg.id)
      if (!p) return
      clearTimeout(p.timer)
      pending.delete(msg.id)
      const { type: _type, id: _id, ...result } = msg
      p.resolve(result)
      if (pending.size === 0) setStatus('idle')
    }
  }

  const ensureSession = () => {
    if (current) return current
    let worker
    const session = { worker: null, isReady: false, settled: false }
    session.ready = new Promise((resolve, reject) => {
      session.resolveReady = resolve
      session.rejectReady = reject
    })
    session.ready.catch(() => {}) // rejections are reported through run() and status
    try {
      worker = createWorker()
    } catch (err) {
      session.settled = true
      const e = makeError('load', String((err && err.message) || err))
      lastError = e
      setStatus('error')
      throw e
    }
    session.worker = worker
    worker.onmessage = (event) => onMessage(session, event.data)
    worker.onerror = (event) => {
      const message = String((event && event.message) || 'Worker error')
      failSession(session, makeError(session.isReady ? 'kernel' : 'load', message))
    }
    current = session
    return session
  }

  /** Runs one simulation. Rejects with an Error whose `code` is load|version|kernel|wrongTable|timeout. */
  function run(input) {
    return new Promise((resolve, reject) => {
      let session
      try {
        session = ensureSession()
      } catch (err) {
        reject(err)
        return
      }
      const id = nextId++
      const timer = setTimeout(() => {
        if (!pending.has(id)) return
        const err = makeError('timeout', `Simulation timed out after ${timeoutMs} ms`)
        lastError = err
        // Terminate the worker; the next request creates a new one.
        session.settled = true
        teardown(session)
        session.rejectReady(err)
        settleAll(session, err)
        setStatus('error')
      }, timeoutMs)
      pending.set(id, { resolve, reject, timer, session })
      refreshStatus()
      try {
        session.worker.postMessage({ type: 'simulate', id, input })
      } catch (err) {
        clearTimeout(timer)
        pending.delete(id)
        failSession(session, makeError('kernel', String((err && err.message) || err)))
      }
    })
  }

  /** Disposes any worker and starts a clean one. Resolves when the kernel is ready. */
  async function retry() {
    dispose()
    setStatus('loading')
    const session = ensureSession()
    const version = await session.ready
    if (pending.size === 0 && status === 'loading') setStatus('idle')
    return version
  }

  /** Terminates the worker and rejects pending requests. Status returns to 'idle'. */
  function dispose() {
    const session = current
    if (session) {
      session.settled = true
      const err = makeError('disposed', 'Kernel client disposed')
      teardown(session)
      session.rejectReady(err)
      settleAll(session, err)
    }
    lastError = null
    setStatus('idle')
  }

  function subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return {
    run,
    retry,
    dispose,
    subscribe,
    getStatus: () => status,
    getError: () => lastError,
    get status() {
      return status
    },
  }
}

/** Shared instance used by the app. */
export const kernelClient = createKernelClient()
