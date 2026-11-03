import busytexUrl from '../../../../vendor/texlive/busytex.js?url'
import wasmUrl from '../../../../vendor/texlive/busytex.wasm?url'
import treeUrl from '../../../../vendor/texlive/texlive.data?url'
import formatUrl from '../../../../vendor/texlive/xelatex.fmt?url'
import type { WorkerRequest, WorkerResponse } from './protocol'
import { LatexError, TexLive, type BusytexFactory } from './texlive'

/**
 * XeLaTeX, off the main thread: typesetting takes a moment, and the engine
 * holds its own 512 MB of memory. It starts once, from files kept for
 * offline use.
 */

const scope = self as unknown as {
  location: Location
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void
}

/**
 * The engine's large files are kept here rather than by the service worker,
 * which on a first visit doesn't see this worker's requests yet. Their names
 * are hashed, so a new version is a new file; older ones are dropped once
 * the engine has started.
 */
const CACHE = 'resumy-texlive'
const FILES = [wasmUrl, formatUrl, treeUrl].map((url) => new URL(url, scope.location.href).href)
const keepsFiles = import.meta.env.PROD && typeof caches !== 'undefined'

async function download(url: string): Promise<Response> {
  if (keepsFiles) {
    const kept = await caches.match(url, { cacheName: CACHE }).catch(() => undefined)
    if (kept) return kept
  }
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  if (keepsFiles) {
    // Not waited for: the engine starts from the download itself.
    const copy = response.clone()
    void caches
      .open(CACHE)
      .then((cache) => cache.put(url, copy))
      .catch(() => {})
  }
  return response
}

async function bytes(url: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await (await download(url)).arrayBuffer())
}

/** Compiles while it downloads; a server that sends WebAssembly with another type needs the slow way. */
async function compileWasm(url: string): Promise<WebAssembly.Module> {
  try {
    return await WebAssembly.compileStreaming(download(url))
  } catch {
    return WebAssembly.compile(await bytes(url))
  }
}

async function dropOlderVersions(): Promise<void> {
  if (!keepsFiles) return
  const cache = await caches.open(CACHE)
  for (const request of await cache.keys()) if (!FILES.includes(request.url)) await cache.delete(request)
}

let engine: Promise<TexLive> | null = null

function start(): Promise<TexLive> {
  engine ??= (async () => {
    const [loader, wasm, format, tree] = await Promise.all([
      // The loader is small, and part of the install like the rest of the app.
      import(/* @vite-ignore */ busytexUrl) as Promise<{ default: BusytexFactory }>,
      compileWasm(wasmUrl),
      bytes(formatUrl),
      bytes(treeUrl),
    ])
    const texLive = await TexLive.start({ createBusytex: loader.default, wasm, format, tree })
    void dropOlderVersions().catch(() => {})
    return texLive
  })()
  // Offline before the files were ever cached: the next document tries again.
  engine.catch(() => (engine = null))
  return engine
}

scope.onmessage = async ({ data }) => {
  if (data.type === 'start') {
    start().catch(() => {})
    return
  }
  let texLive: TexLive
  try {
    texLive = await start()
  } catch (error) {
    scope.postMessage({ id: data.id, ok: false, reason: 'unavailable', message: String(error) })
    return
  }
  try {
    const { pdf } = texLive.compile(data.source, data.files)
    scope.postMessage({ id: data.id, ok: true, pdf }, [pdf.buffer])
  } catch (error) {
    const log = error instanceof LatexError ? error.log : undefined
    scope.postMessage({ id: data.id, ok: false, reason: 'latex', message: String(error), log })
  }
}
