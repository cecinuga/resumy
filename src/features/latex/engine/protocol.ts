/** Messages between the page (client.ts) and the LaTeX worker (latex.worker.ts). */

export type WorkerRequest =
  /** Starts the engine ahead of the first document: it takes a while to download. */
  | { type: 'start' }
  | { type: 'compile'; id: number; source: string; files: Record<string, Uint8Array> }

export type WorkerResponse =
  | { id: number; ok: true; pdf: Uint8Array }
  /** `unavailable`: the engine couldn't be loaded; `latex`: the document didn't compile. */
  | { id: number; ok: false; reason: 'unavailable' | 'latex'; message: string; log?: string }
