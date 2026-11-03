#!/usr/bin/env node
/**
 * TeX Live for Resumy's PDFs, in vendor/texlive/ (not committed): the XeTeX
 * engine (busytex: TeX Live 2026 compiled to WebAssembly, as released by the
 * wasmtex project) and only the TeX Live files Resumy's documents read.
 *
 *   node scripts/texlive.mjs                  builds vendor/texlive/ (dev, build and test run it first)
 *   node scripts/texlive.mjs --from <dir>     takes the release files from <dir> instead of downloading them
 *   node scripts/texlive.mjs --trace <dir>    compiles each document folder in <dir> (main.tex and the files
 *                                             it reads) with all of TeX Live, and lists in
 *                                             scripts/texlive-files.txt the TeX Live files they read
 *
 * The release is pinned and every file is checked against its SHA-256 hash.
 * It is kept in node_modules/.cache/texlive/, so the download (435 MB, as
 * the release only ships as one archive) happens once.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(ROOT, 'node_modules/.cache/texlive/0.1.1')
const OUT = path.join(ROOT, 'vendor/texlive')
const FILE_LIST = path.join(ROOT, 'scripts/texlive-files.txt')

const RELEASE = {
  url: 'https://github.com/bofeizhu/wasmtex/releases/download/assets-v0.1.1/wasmtex-assets-0.1.1.tar.gz',
  sha256: '235d81a7427d3c550b551b1fc03cb9e6b055fa199cb506c8e8a1e2492860e150',
  files: {
    'busytex.js': '81aa161c71d8cca6586c11b7dbd76ddedd48d7523300ff75fa9ba49703885678',
    'busytex.wasm': 'cbbbf1799b460218a089504a70f323190cab44695a766f1acdf991eb19ad037c',
    'core.js': '66b4b78561a20abfa0b5538a13cc1972fd5fdf332618e1c5a51bf0a1b74047df',
    'core.data': '1989128fa45214de38337a8ae44524ae711b0157d2e43aed06a1b418ca8d68ba',
    'formats/xelatex.fmt': '0bc57eb61e49d823c6abfd930de7669a60b8ca8f7c61507ea4a7ea805b436608',
    'licenses.json': '224e88f928f76b4937620f2fa31a1642ee657dbc0cce4a19d9716a18405ec5b0',
  },
}

/** Bumped whenever what this script writes changes, so vendor/texlive/ is rebuilt. */
const OUTPUT_VERSION = 4

// The engine's environment and command lines, as src/features/latex/engine/texlive.ts runs them.
const ENV = {
  TEXMFDIST: '/texlive/texmf-dist',
  TEXMFVAR: '/texlive/texmf-dist/texmf-var',
  TEXMFCNF: '/texlive/texmf-dist/web2c',
  FONTCONFIG_PATH: '/texlive',
}
const XELATEX = ['xelatex', '--no-shell-escape', '--interaction=nonstopmode', '--halt-on-error', '--no-pdf', '--fmt', '/texlive/xelatex.fmt', 'main.tex']
const XDVIPDFMX = ['xdvipdfmx', '-V', '4', '-o', 'main.pdf', 'main.xdv']
/** Fonts are loaded by file name: fontconfig, which would read every font in TeX Live to find them by name, gets none. */
const FONTS_CONF = '<?xml version="1.0"?>\n<fontconfig></fontconfig>\n'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function verified(file, hash) {
  try {
    return sha256(await readFile(file)) === hash
  } catch {
    return false
  }
}

/** The release files in the cache: copied from `from`, or downloaded. */
async function ensureRelease(from) {
  const missing = []
  for (const [name, hash] of Object.entries(RELEASE.files)) {
    if (!(await verified(path.join(CACHE, name), hash))) missing.push(name)
  }
  if (missing.length === 0) return
  await mkdir(path.join(CACHE, 'formats'), { recursive: true })

  if (from) {
    for (const name of missing) await copyFile(path.join(from, name), path.join(CACHE, name))
  } else {
    const archive = path.join(CACHE, 'release.tar.gz')
    if (!(await verified(archive, RELEASE.sha256))) {
      console.log(`texlive: downloading the TeX engine (435 MB, once) from ${RELEASE.url}`)
      const response = await fetch(RELEASE.url)
      if (!response.ok || !response.body) throw new Error(`Download failed: ${response.status} ${response.statusText}`)
      const total = Number(response.headers.get('content-length')) || 0
      let received = 0
      let shown = 0
      const progress = new TransformStream({
        transform(chunk, controller) {
          received += chunk.length
          if (total && received / total >= shown + 0.1) {
            shown = Math.floor((received / total) * 10) / 10
            console.log(`texlive: ${Math.round(shown * 100)}%`)
          }
          controller.enqueue(chunk)
        },
      })
      await pipeline(Readable.fromWeb(response.body.pipeThrough(progress)), createWriteStream(archive))
      if (!(await verified(archive, RELEASE.sha256))) throw new Error('The downloaded archive does not match its SHA-256 hash')
    }
    const tar = spawnSync('tar', ['-xzf', archive, '-C', CACHE, ...missing.map((name) => `./${name}`)], { stdio: 'inherit' })
    if (tar.status !== 0) {
      // Some tar versions list the members without the leading "./".
      const retry = spawnSync('tar', ['-xzf', archive, '-C', CACHE, ...missing], { stdio: 'inherit' })
      if (retry.status !== 0) throw new Error('Could not extract the release archive')
    }
    await rm(archive)
  }
  for (const name of missing) {
    if (!(await verified(path.join(CACHE, name), RELEASE.files[name]))) throw new Error(`${name} does not match its SHA-256 hash`)
  }
}

/** The engine with all of TeX Live in its file system, under Node. */
async function bootFullTeXLive(log) {
  const require = createRequire(import.meta.url)
  const Module = {
    thisProgram: '/bin/busytex',
    noInitialRun: true,
    locateFile: (name) => path.join(CACHE, name),
    print: log,
    printErr: log,
    preRun: [() => Object.assign(Module.ENV, ENV)],
  }
  // core.js reads this global and preloads TeX Live into the file system as the engine starts.
  globalThis.BusytexPipeline = Module
  const corePath = path.join(CACHE, 'core.js')
  delete require.cache[corePath]
  require(corePath)
  const engine = await require(path.join(CACHE, 'busytex.js'))(Module)
  delete globalThis.BusytexPipeline
  // Files of the preloaded package can't be overwritten in place.
  engine.FS.unlink('/texlive/fonts.conf')
  engine.FS.writeFile('/texlive/fonts.conf', FONTS_CONF)
  engine.FS.writeFile('/texlive/xelatex.fmt', await readFile(path.join(CACHE, 'formats/xelatex.fmt')))
  return engine
}

async function trace(documents) {
  let log = ''
  const engine = await bootFullTeXLive((line) => (log += `${line}\n`))
  const { FS } = engine
  const read = new Set()
  const open = FS.open
  FS.open = function (target, ...rest) {
    const stream = open.call(this, target, ...rest)
    if (typeof target === 'string') {
      const { path: resolved, node } = FS.lookupPath(target, { follow: true })
      // ls-R, the file name database, is made for the files listed.
      if (FS.isFile(node.mode) && resolved.startsWith('/texlive/texmf-dist/') && !resolved.endsWith('/ls-R')) read.add(resolved)
    }
    return stream
  }
  // Every run starts from the engine as it booted (see texlive.ts).
  const boot = engine.HEAPU8.slice()
  const stack = engine.asm.stackSave()
  const run = (argv) => {
    engine.HEAPU8.set(boot)
    engine.asm.stackRestore(stack)
    let status
    try {
      // callMain prepends the program name to the array it is given.
      status = engine.callMain([...argv])
    } catch (error) {
      status = error?.status ?? 1
    }
    engine._flush_streams()
    process.exitCode = 0
    return status
  }

  const names = (await readdir(documents, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  for (const name of names) {
    const source = path.join(documents, name)
    const work = `/work-${name}`
    FS.mkdirTree(work)
    for (const file of await readdir(source, { recursive: true })) {
      const full = path.join(source, file)
      if ((await stat(full)).isDirectory()) FS.mkdirTree(`${work}/${file}`)
      else FS.writeFile(`${work}/${file}`, await readFile(full))
    }
    FS.chdir(work)
    log = ''
    if (run(XELATEX) !== 0 || run(XDVIPDFMX) !== 0 || !FS.analyzePath(`${work}/main.pdf`).exists) {
      console.error(log)
      throw new Error(`${name} did not compile`)
    }
    console.log(`texlive: traced ${name}`)
  }

  const files = [...read].sort()
  await writeFile(
    FILE_LIST,
    [
      '# The TeX Live files Resumy documents read, from: node scripts/texlive.mjs --trace <dir>.',
      '# Only these go into vendor/texlive/texlive.data.',
      ...files,
      '',
    ].join('\n'),
  )
  console.log(`texlive: ${files.length} files listed in ${path.relative(ROOT, FILE_LIST)}`)
}

/** The kpathsea file name database of a tree: every directory, with what it holds. */
function lsR(root, files) {
  const directories = new Map([['.', new Set()]])
  for (const file of files) {
    const parts = path.posix.relative(root, file).split('/')
    for (let depth = 0; depth < parts.length; depth += 1) {
      const directory = depth === 0 ? '.' : `./${parts.slice(0, depth).join('/')}`
      if (!directories.has(directory)) directories.set(directory, new Set())
      directories.get(directory).add(parts[depth])
    }
  }
  const sections = [...directories].map(([directory, names]) => `${directory}:\n${[...names].sort().join('\n')}\n`)
  return `% ls-R -- filename database for kpathsea; do not change this line.\n${sections.join('\n')}`
}

/**
 * The files as one: a little-endian uint32 with the length of a JSON list
 * of [path, length], that list, then the files' bytes in its order.
 */
function pack(files) {
  const index = new TextEncoder().encode(JSON.stringify(files.map(([name, bytes]) => [name, bytes.length])))
  const header = new Uint8Array(4)
  new DataView(header.buffer).setUint32(0, index.length, true)
  return Buffer.concat([header, index, ...files.map(([, bytes]) => bytes)])
}

/**
 * The Emscripten loader as an ES module. It always runs as in a web worker,
 * where Resumy runs it: under Node (tests) it would otherwise read files
 * and set the process exit code itself, so Node's globals are hidden from it.
 */
function esModule(loader) {
  return [
    '// busytex (https://github.com/busytex/busytex), MIT licensed. Generated by scripts/texlive.mjs.',
    'const createBusytex = ((process, require, module, exports, define, __filename, __dirname, importScripts, self) => {',
    loader,
    'return busytex',
    '})(undefined, undefined, undefined, undefined, undefined, undefined, undefined,',
    '  globalThis.importScripts ?? (() => {}), globalThis.self?.location ? globalThis.self : { location: { href: \'/\' } })',
    'export default createBusytex',
    '',
  ].join('\n')
}

async function build() {
  const listed = (await readFile(FILE_LIST, 'utf8')).split('\n').filter((line) => line && !line.startsWith('#'))
  const stamp = sha256(JSON.stringify({ OUTPUT_VERSION, files: RELEASE.files, listed, ENV, XELATEX, XDVIPDFMX }))
  const outputs = ['busytex.js', 'busytex.wasm', 'xelatex.fmt', 'texlive.data', 'licenses.json']
  if ((await readFile(path.join(OUT, 'stamp'), 'utf8').catch(() => '')) === stamp && outputs.every((name) => existsSync(path.join(OUT, name)))) {
    return
  }

  const engine = await bootFullTeXLive(() => {})
  // Besides TeX Live: the program file, from which kpathsea finds TeX Live, and the user database it reads for "~".
  const files = ['/bin/busytex', '/etc/passwd', ...listed].map((name) => [name, Buffer.from(engine.FS.readFile(name))])
  files.push(['/texlive/fonts.conf', Buffer.from(FONTS_CONF)])
  files.push(['/texlive/texmf-dist/ls-R', Buffer.from(lsR('/texlive/texmf-dist', listed))])
  process.exitCode = 0

  await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  await writeFile(path.join(OUT, 'texlive.data'), pack(files))
  await writeFile(path.join(OUT, 'busytex.js'), esModule(await readFile(path.join(CACHE, 'busytex.js'), 'utf8')))
  await copyFile(path.join(CACHE, 'busytex.wasm'), path.join(OUT, 'busytex.wasm'))
  await copyFile(path.join(CACHE, 'formats/xelatex.fmt'), path.join(OUT, 'xelatex.fmt'))
  await copyFile(path.join(CACHE, 'licenses.json'), path.join(OUT, 'licenses.json'))
  await writeFile(path.join(OUT, 'stamp'), stamp)
  const size = files.reduce((total, [, bytes]) => total + bytes.length, 0)
  console.log(`texlive: vendor/texlive/ built, ${files.length} TeX Live files (${(size / 1e6).toFixed(1)} MB)`)
}

const args = process.argv.slice(2)
const option = (name) => {
  const index = args.indexOf(name)
  return index === -1 ? undefined : path.resolve(args[index + 1] ?? '')
}

try {
  await ensureRelease(option('--from'))
  const documents = option('--trace')
  if (documents) await trace(documents)
  else await build()
} catch (error) {
  console.error(`texlive: ${error instanceof Error ? error.message : error}`)
  if (process.env.DEBUG) console.error(error)
  process.exit(1)
}
