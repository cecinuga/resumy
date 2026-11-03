import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkerRequest, WorkerResponse } from './protocol'

/** A response before the worker adds the id of the request it answers. */
type Answer = WorkerResponse extends infer Response ? (Response extends unknown ? Omit<Response, 'id'> : never) : never

/** A worker that answers compiles when told to. */
class FakeWorker {
  static last: FakeWorker | null = null
  onmessage: ((event: { data: WorkerResponse }) => void) | null = null
  onerror: ((event: { message: string; preventDefault(): void }) => void) | null = null
  readonly received: WorkerRequest[] = []
  terminated = false

  constructor() {
    FakeWorker.last = this
  }

  postMessage(request: WorkerRequest) {
    this.received.push(request)
  }

  terminate() {
    this.terminated = true
  }

  compiles() {
    return this.received.filter((request) => request.type === 'compile')
  }

  answer(response: Answer) {
    const last = this.compiles().at(-1)!
    this.onmessage?.({ data: { ...response, id: last.id } as WorkerResponse })
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('Worker', FakeWorker)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const pdf = (byte: number) => Uint8Array.from([byte])

describe('compileLatex', () => {
  it('compiles one document at a time, in order', async () => {
    const { compileLatex } = await import('./client')
    const first = compileLatex('one', {})
    const second = compileLatex('two', {})
    const worker = FakeWorker.last!
    expect(worker.compiles().map((request) => request.type === 'compile' && request.source)).toEqual(['one'])

    worker.answer({ ok: true, pdf: pdf(1) })
    expect(await first).toEqual(pdf(1))
    expect(worker.compiles()).toHaveLength(2)
    worker.answer({ ok: true, pdf: pdf(2) })
    expect(await second).toEqual(pdf(2))
  })

  it('replaces a waiting document of the same kind', async () => {
    const { compileLatex, SupersededError } = await import('./client')
    const running = compileLatex('first preview', {}, { kind: 'preview' })
    const replaced = compileLatex('second preview', {}, { kind: 'preview' })
    const download = compileLatex('download', {})
    const latest = compileLatex('third preview', {}, { kind: 'preview' })
    await expect(replaced).rejects.toBeInstanceOf(SupersededError)

    const worker = FakeWorker.last!
    worker.answer({ ok: true, pdf: pdf(1) })
    await running
    worker.answer({ ok: true, pdf: pdf(2) })
    expect(await download).toEqual(pdf(2))
    worker.answer({ ok: true, pdf: pdf(3) })
    expect(await latest).toEqual(pdf(3))
    expect(worker.compiles().map((request) => request.type === 'compile' && request.source)).toEqual(['first preview', 'download', 'third preview'])
  })

  it('tells an engine that could not load from a document that failed', async () => {
    const { compileLatex, LatexUnavailableError } = await import('./client')
    const offline = compileLatex('one', {})
    const broken = compileLatex('two', {})
    const worker = FakeWorker.last!
    worker.answer({ ok: false, reason: 'unavailable', message: 'offline' })
    await expect(offline).rejects.toBeInstanceOf(LatexUnavailableError)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    worker.answer({ ok: false, reason: 'latex', message: 'XeLaTeX stopped', log: '! Undefined control sequence.' })
    await expect(broken).rejects.toThrow('XeLaTeX stopped')
    expect(error).toHaveBeenCalledWith('! Undefined control sequence.')
  })

  it('starts a new worker after the last one failed to load', async () => {
    const { compileLatex, LatexUnavailableError, preloadLatex } = await import('./client')
    preloadLatex()
    const first = FakeWorker.last!
    expect(first.received).toEqual([{ type: 'start' }])
    const waiting = compileLatex('one', {})
    first.onerror?.({ message: 'Failed to fetch', preventDefault() {} })
    await expect(waiting).rejects.toBeInstanceOf(LatexUnavailableError)
    expect(first.terminated).toBe(true)

    void compileLatex('two', {})
    expect(FakeWorker.last).not.toBe(first)
  })
})
