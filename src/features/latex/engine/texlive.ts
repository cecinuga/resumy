/**
 * XeLaTeX in WebAssembly: busytex (TeX Live 2026 compiled with Emscripten)
 * and the few TeX Live files Resumy's documents read, both prepared by
 * scripts/texlive.mjs in vendor/texlive/. Runs wherever WebAssembly does:
 * in the browser's worker (latex.worker.ts) and in tests under Node.
 */

/** The parts of Emscripten's file system this uses. */
interface FileSystem {
  mkdirTree(path: string): void
  writeFile(path: string, data: string | Uint8Array): void
  readFile(path: string): Uint8Array
  readdir(path: string): string[]
  unlink(path: string): void
  rmdir(path: string): void
  chdir(path: string): void
  isDir(mode: number): boolean
  stat(path: string): { mode: number }
  analyzePath(path: string): { exists: boolean }
  close(stream: unknown): void
  streams: ({ fd: number } | null)[]
}

interface Busytex {
  FS: FileSystem
  ENV: Record<string, string>
  HEAPU8: Uint8Array
  asm: { stackSave(): number; stackRestore(pointer: number): void }
  callMain(args: string[]): number
  _flush_streams(): void
}

/** The default export of vendor/texlive/busytex.js. */
export type BusytexFactory = (options: object) => Promise<Busytex>

export interface TexLiveFiles {
  createBusytex: BusytexFactory
  /** busytex.wasm, compiled. */
  wasm: WebAssembly.Module
  /** xelatex.fmt: LaTeX, preloaded. */
  format: Uint8Array
  /** texlive.data: the TeX Live files, packed by scripts/texlive.mjs. */
  tree: Uint8Array
}

/** A document that didn't compile, with what XeLaTeX said about it. */
export class LatexError extends Error {
  readonly log: string

  constructor(message: string, log: string) {
    super(message)
    this.name = 'LatexError'
    this.log = log
  }
}

// The environment and command lines that scripts/texlive.mjs traces with: keep them in step.
const ENV = {
  TEXMFDIST: '/texlive/texmf-dist',
  TEXMFVAR: '/texlive/texmf-dist/texmf-var',
  TEXMFCNF: '/texlive/texmf-dist/web2c',
  FONTCONFIG_PATH: '/texlive',
}
const XELATEX = ['xelatex', '--no-shell-escape', '--interaction=nonstopmode', '--halt-on-error', '--no-pdf', '--fmt', '/texlive/xelatex.fmt', 'main.tex']
/** PDF 1.4: a classic cross-reference table, which appendPrivateData needs to store the resume inside. */
const XDVIPDFMX = ['xdvipdfmx', '-V', '4', '-o', 'main.pdf', 'main.xdv']

const WORK = '/work'

/** The files packed by scripts/texlive.mjs: a uint32 length, a JSON list of [path, length], then their bytes. */
function unpack(data: Uint8Array): [string, Uint8Array][] {
  const indexLength = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, true)
  const index = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + indexLength))) as [string, number][]
  let offset = 4 + indexLength
  return index.map(([path, length]) => {
    const bytes = data.subarray(offset, offset + length)
    offset += length
    return [path, bytes]
  })
}

const directoryOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'

/** The first byte after which the memory is all zeros. */
function usedLength(heap: Uint8Array): number {
  const words = new Uint32Array(heap.buffer, heap.byteOffset, heap.byteLength >>> 2)
  let end = words.length
  while (end > 0 && words[end - 1] === 0) end -= 1
  return end * 4
}

export class TexLive {
  private readonly engine: Busytex
  /** The engine's memory as it booted: every run starts from it, as a fresh process would. */
  private readonly boot: Uint8Array
  private readonly stack: number
  private output = ''

  private constructor(engine: Busytex) {
    this.engine = engine
    this.boot = engine.HEAPU8.slice(0, usedLength(engine.HEAPU8))
    this.stack = engine.asm.stackSave()
  }

  static async start({ createBusytex, wasm, format, tree }: TexLiveFiles): Promise<TexLive> {
    let texLive: TexLive | null = null
    const log = (line: string) => {
      if (texLive) texLive.output += `${line}\n`
    }
    const engine = await createBusytex({
      // busytex is every TeX program in one; the first argument picks one.
      thisProgram: '/bin/busytex',
      noInitialRun: true,
      print: log,
      printErr: log,
      instantiateWasm(imports: WebAssembly.Imports, receive: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void) {
        void WebAssembly.instantiate(wasm, imports).then((instance) => receive(instance, wasm))
        return {}
      },
      preRun: [(module: Busytex) => Object.assign(module.ENV, ENV)],
    })
    const { FS } = engine
    for (const [path, bytes] of unpack(tree)) {
      FS.mkdirTree(directoryOf(path))
      FS.writeFile(path, bytes)
    }
    FS.writeFile('/texlive/xelatex.fmt', format)
    texLive = new TexLive(engine)
    return texLive
  }

  /** Compiles main.tex, with the files it reads by path next to it, into a PDF. */
  compile(source: string, files: Readonly<Record<string, Uint8Array>>): { pdf: Uint8Array; log: string } {
    const { FS } = this.engine
    // The previous document's folder goes; it can't while it is the current one.
    FS.chdir('/')
    this.remove(WORK)
    FS.mkdirTree(WORK)
    FS.writeFile(`${WORK}/main.tex`, source)
    for (const [path, bytes] of Object.entries(files)) {
      FS.mkdirTree(directoryOf(`${WORK}/${path}`))
      FS.writeFile(`${WORK}/${path}`, bytes)
    }
    FS.chdir(WORK)
    this.output = ''
    const status = this.run(XELATEX)
    if (status !== 0 || !FS.analyzePath(`${WORK}/main.xdv`).exists) throw new LatexError(`XeLaTeX stopped with status ${status}`, this.output)
    this.run(XDVIPDFMX)
    if (!FS.analyzePath(`${WORK}/main.pdf`).exists) throw new LatexError('xdvipdfmx wrote no PDF', this.output)
    return { pdf: FS.readFile(`${WORK}/main.pdf`), log: this.output }
  }

  private run(argv: readonly string[]): number {
    const { engine } = this
    engine.HEAPU8.set(this.boot)
    engine.HEAPU8.fill(0, this.boot.length)
    engine.asm.stackRestore(this.stack)
    let status: number
    try {
      // callMain prepends the program name to the array it is given.
      status = engine.callMain([...argv])
    } catch (error) {
      // A crash, not an exit status (callMain returns those). The next run starts afresh all the same.
      status = 1
      this.output += `${String(error)}\n`
    }
    engine._flush_streams()
    // The program's open files, which a process would close as it exits.
    for (const stream of engine.FS.streams) if (stream && stream.fd > 2) engine.FS.close(stream)
    return status
  }

  private remove(path: string): void {
    const { FS } = this.engine
    if (!FS.analyzePath(path).exists) return
    for (const name of FS.readdir(path)) {
      if (name === '.' || name === '..') continue
      const child = `${path}/${name}`
      if (FS.isDir(FS.stat(child).mode)) this.remove(child)
      else FS.unlink(child)
    }
    FS.rmdir(path)
  }
}
