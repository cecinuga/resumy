import type { Resume } from '../resume/model/types'
import { compileLatex, SupersededError } from './engine/client'
import { texFontPath, type FontFile } from './fonts'
import { resumeToLatex } from './resumeToLatex'
import { woffToSfnt } from './woff'

// Font files are emitted by Vite as hashed assets; this maps file names to their URLs.
// Only the Latin ones are precached; other scripts are fetched (then cached) when a resume uses them.
const FONT_URLS = import.meta.glob<string>(
  '/node_modules/@fontsource/{source-sans-3,inter,nunito-sans,source-serif-4,eb-garamond}/files/*-{latin,latin-ext,vietnamese,cyrillic,cyrillic-ext,greek,greek-ext}-{400,700}-{normal,italic}.woff',
  { query: '?url', import: 'default', eager: true },
)

/** Each font file as TrueType, converted once. */
const fonts = new Map<string, Promise<Uint8Array>>()

function loadFont({ packageName, fileName }: FontFile): Promise<Uint8Array> {
  const url = FONT_URLS[`/node_modules/@fontsource/${packageName}/files/${fileName}`]
  if (!url) return Promise.reject(new Error(`Missing font file ${fileName}`))
  let font = fonts.get(url)
  if (!font) {
    font = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${fileName}: ${response.status}`)
        return response.arrayBuffer()
      })
      .then((woff) => woffToSfnt(new Uint8Array(woff)))
    // A failed download is tried again next time.
    font.catch(() => fonts.delete(url))
    fonts.set(url, font)
  }
  return font
}

let last: { key: string; pdf: Promise<Uint8Array> } | null = null

/**
 * The resume as a PDF, through LaTeX. The same document twice in a row (a
 * download right after the preview) compiles once.
 * `kind`: see compileLatex.
 */
export async function compileResume(resume: Resume, { kind }: { kind?: string } = {}): Promise<Uint8Array<ArrayBuffer>> {
  const document = resumeToLatex(resume)
  const key = `${document.source}\n${resume.basics.photo ?? ''}`
  if (last?.key !== key) {
    const pdf = (async () => {
      const files: Record<string, Uint8Array> = { ...document.images }
      await Promise.all(
        document.fonts.map(async (file) => {
          // Copied: the worker takes the bytes it is sent.
          files[texFontPath(file)] = (await loadFont(file)).slice()
        }),
      )
      return compileLatex(document.source, files, { kind })
    })()
    last = { key, pdf }
    pdf.catch(() => {
      if (last?.pdf === pdf) last = null
    })
  }
  try {
    // Each caller gets its own copy: pdf.js takes over the bytes it reads.
    return (await last.pdf).slice()
  } catch (error) {
    // A download that joined a waiting preview, which a newer preview then replaced: it compiles on its own.
    if (!kind && error instanceof SupersededError) return compileResume(resume)
    throw error
  }
}
