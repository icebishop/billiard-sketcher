// Mock-based tests for kernelClient: fake worker + fake timers.
// Validates: Requirements 1.2, 1.4, 1.5, 5.5, 5.6
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createKernelClient } from './kernelClient.js'

const VERSION = '1.0.0-test'

function makeFactory() {
  const workers = []
  const createWorker = vi.fn(() => {
    const w = {
      onmessage: null,
      onerror: null,
      posted: [],
      terminated: false,
      postMessage(m) {
        this.posted.push(m)
      },
      terminate() {
        this.terminated = true
      },
      emit(data) {
        this.onmessage && this.onmessage({ data })
      },
    }
    workers.push(w)
    return w
  })
  return { workers, createWorker }
}

describe('kernelClient (fake worker)', () => {
  let f
  let client
  beforeEach(() => {
    vi.useFakeTimers()
    f = makeFactory()
    client = createKernelClient({ createWorker: f.createWorker, timeoutMs: 10_000, expectedVersion: VERSION })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('creates no worker until the first run, then creates exactly one', () => {
    expect(f.createWorker).not.toHaveBeenCalled()
    expect(client.status).toBe('idle')
    client.run({ a: 1 })
    expect(f.createWorker).toHaveBeenCalledTimes(1)
    expect(client.status).toBe('loading')
    expect(f.workers[0].posted[0]).toMatchObject({ type: 'simulate', input: { a: 1 } })
  })

  it('reuses the same worker for later runs', async () => {
    const p1 = client.run({ n: 1 })
    f.workers[0].emit({ type: 'ready', version: VERSION })
    expect(client.status).toBe('running')
    const id1 = f.workers[0].posted[0].id
    f.workers[0].emit({ type: 'result', id: id1, events: [1] })
    await expect(p1).resolves.toEqual({ events: [1] })
    expect(client.status).toBe('idle')

    const p2 = client.run({ n: 2 })
    expect(f.createWorker).toHaveBeenCalledTimes(1)
    const id2 = f.workers[0].posted[1].id
    f.workers[0].emit({ type: 'result', id: id2, events: [2] })
    await expect(p2).resolves.toEqual({ events: [2] })
  })

  it('fails on load error, disposes the worker, and retry starts a new one', async () => {
    const p = client.run({})
    const expectation = expect(p).rejects.toMatchObject({ code: 'load' })
    f.workers[0].emit({ type: 'error', code: 'load', message: 'wasm failed' })
    await expectation
    expect(client.status).toBe('error')
    expect(f.workers[0].terminated).toBe(true)

    const retryP = client.retry()
    expect(f.createWorker).toHaveBeenCalledTimes(2)
    f.workers[1].emit({ type: 'ready', version: VERSION })
    await expect(retryP).resolves.toBe(VERSION)
    expect(client.status).toBe('idle')
  })

  it('rejects with timeout after 10 s, terminates the worker, and uses a new one next time', async () => {
    const p = client.run({})
    const expectation = expect(p).rejects.toMatchObject({ code: 'timeout' })
    f.workers[0].emit({ type: 'ready', version: VERSION })
    vi.advanceTimersByTime(9_999)
    expect(f.workers[0].terminated).toBe(false)
    vi.advanceTimersByTime(1)
    await expectation
    expect(f.workers[0].terminated).toBe(true)
    expect(client.status).toBe('error')

    client.run({})
    expect(f.createWorker).toHaveBeenCalledTimes(2)
    expect(f.workers[1]).not.toBe(f.workers[0])
  })

  it('passes a kernel error through and keeps the worker', async () => {
    const p = client.run({})
    f.workers[0].emit({ type: 'ready', version: VERSION })
    const expectation = expect(p).rejects.toMatchObject({ code: 'wrongTable', message: 'bad table' })
    f.workers[0].emit({ type: 'error', id: f.workers[0].posted[0].id, code: 'wrongTable', message: 'bad table' })
    await expectation
    expect(f.workers[0].terminated).toBe(false)
    expect(client.status).toBe('idle')
  })
})
