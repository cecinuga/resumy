import type { WorkerRequest, WorkerResponse } from './protocol'

/**
 * The page's side of the LaTeX worker. Documents compile one at a time; a
 * newer document of the same kind (the preview, as the person edits)
 * replaces one still waiting, which then fails with SupersededError.
 */

/** The engine couldn't be loaded: offline before it was ever downloaded, or refused by the browser. */
export class LatexUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LatexUnavailableError'
  }
}

/** A newer document of the same kind took this one's place before it compiled. */
export class SupersededError extends Error {
  constructor() {
    super('Replaced by a newer document')
    this.name = 'SupersededError'
  }
}

interface Job {
  id: number
  kind?: string
  source: string
  files: Record<string, Uint8Array>
  resolve: (pdf: Uint8Array) => void
  reject: (error: Error) => void
}

let worker: Worker | null = null
let waiting: Job[] = []
let running: Job | null = null
let nextId = 1

function send(request: WorkerRequest): void {
  if (!worker) {
    if (typeof Worker === 'undefined') throw new LatexUnavailableError('This browser runs no workers')
    worker = new Worker(new URL('./latex.worker.ts', import.meta.url), { type: 'module', name: 'latex' })
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      const job = running
      if (!job || job.id !== data.id) return
      running = null
      if (data.ok) job.resolve(data.pdf)
      else if (data.reason === 'unavailable') job.reject(new LatexUnavailableError(data.message))
      else {
        if (data.log) console.error(data.log)
        job.reject(new Error(data.message))
      }
      next()
    }
    // The worker's own script didn't load (offline, first visit): everything waiting fails, and the next document starts a new one.
    worker.onerror = (event) => {
      event.preventDefault()
      worker?.terminate()
      worker = null
      const failed = [...(running ? [running] : []), ...waiting]
      running = null
      waiting = []
      for (const job of failed) job.reject(new LatexUnavailableError(event.message || 'The LaTeX worker failed to load'))
    }
  }
  worker.postMessage(request)
}

function next(): void {
  if (running) return
  const job = waiting.shift()
  if (!job) return
  running = job
  send({ type: 'compile', id: job.id, source: job.source, files: job.files })
}

/** Starts downloading and starting the engine, so the first PDF doesn't wait for it. */
export function preloadLatex(): void {
  if (typeof Worker !== 'undefined') send({ type: 'start' })
}

/**
 * Compiles main.tex (`source`), with the files it reads by path, into a PDF.
 * `kind`: documents of one kind replace each other while they wait.
 */
export function compileLatex(source: string, files: Record<string, Uint8Array>, { kind }: { kind?: string } = {}): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (typeof Worker === 'undefined') {
      reject(new LatexUnavailableError('This browser runs no workers'))
      return
    }
    if (kind) {
      for (const job of waiting) if (job.kind === kind) job.reject(new SupersededError())
      waiting = waiting.filter((job) => job.kind !== kind)
    }
    waiting.push({ id: nextId++, kind, source, files, resolve, reject })
    next()
  })
}
