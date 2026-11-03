import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { TexLive, type BusytexFactory } from '../features/latex/engine/texlive'
import { texFontPath, type FontFile } from '../features/latex/fonts'
import type { LatexDocument } from '../features/latex/resumeToLatex'
import { woffToSfnt } from '../features/latex/woff'

/** The files a document reads, as XeTeX finds them next to it: fonts from node_modules, converted to TrueType. */
export async function documentFiles(document: LatexDocument): Promise<Record<string, Uint8Array>> {
  const fonts = await Promise.all(
    document.fonts.map(async (file: FontFile) => {
      const woff = await readFile(path.resolve('node_modules/@fontsource', file.packageName, 'files', file.fileName))
      return [texFontPath(file), await woffToSfnt(new Uint8Array(woff))] as const
    }),
  )
  return { ...Object.fromEntries(fonts), ...document.images }
}

/** A small PNG photo as the editor stores one. */
export async function samplePhoto(): Promise<string> {
  return `data:image/png;base64,${(await readFile('public/icons/icon-192.png')).toString('base64')}`
}

let started: Promise<TexLive> | null = null

/** XeLaTeX from vendor/texlive/, started once per test file. */
export function texLive(): Promise<TexLive> {
  started ??= (async () => {
    const folder = path.resolve('vendor/texlive')
    const loader = (await import(/* @vite-ignore */ pathToFileURL(path.join(folder, 'busytex.js')).href)) as { default: BusytexFactory }
    const [wasm, format, tree] = await Promise.all(['busytex.wasm', 'xelatex.fmt', 'texlive.data'].map((name) => readFile(path.join(folder, name))))
    return TexLive.start({ createBusytex: loader.default, wasm: await WebAssembly.compile(wasm!), format: format!, tree: tree! })
  })()
  return started
}

/** The document compiled to a PDF, the way the app compiles it. */
export async function compileDocument(document: LatexDocument): Promise<Uint8Array> {
  return (await texLive()).compile(document.source, await documentFiles(document)).pdf
}
