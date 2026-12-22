import { Font } from '@react-pdf/renderer'
import { getResumeFont, RESUME_FONTS } from '../resume/design/fonts'
import { getTemplate } from '../resume/design/templates'
import { printableResume, printedText } from '../resume/model/printable'
import type { Resume } from '../resume/model/types'
import { PACKAGES, pdfFontFamilies, subsetFamily, subsetsOf } from './fontCoverage'

/**
 * Fonts are embedded in the PDF (subsetted to the glyphs used) so the text
 * extracts exactly, which is what ATS software reads. Every script file of
 * every font is registered here; a document lists (and so downloads) only the
 * ones its text uses (see pdfFontFamilies).
 */

/** Maps a font file name such as "inter-latin-400-normal.woff" to a loadable source. */
export type FontFileResolver = (fileName: string, packageName: string) => string

const FACES = [
  { weight: 400, style: 'normal' },
  { weight: 400, style: 'italic' },
  { weight: 700, style: 'normal' },
  { weight: 700, style: 'italic' },
] as const

const SPACE = 0x20
const NO_BREAK_SPACE = 0xa0

/** Letters that look like punctuation: "ʼ" (U+02BC) for the apostrophe "’". */
const isModifierLetter = (codePoint: number) => /\p{Lm}/u.test(String.fromCodePoint(codePoint))

/** Of the characters that share a glyph, the one people type first: "-" before a soft hyphen, "’" before "ʼ". */
const byPlainness = (a: number, b: number) => Number(isModifierLetter(a)) - Number(isModifierLetter(b)) || a - b

let registered = false

export function registerPdfFonts(resolve: FontFileResolver): void {
  if (registered) return
  for (const font of RESUME_FONTS) {
    const packageName = PACKAGES[font.id].name
    for (const subset of subsetsOf(font)) {
      // Registering only maps names to files; nothing is fetched until a document uses the family.
      Font.register({
        family: subsetFamily(font, subset),
        fonts: FACES.map(({ weight, style }) => ({
          src: resolve(`${packageName}-${subset}-${weight}-${style}.woff`, packageName),
          fontWeight: weight,
          fontStyle: style,
        })),
      })
    }
  }
  // Hyphenated words come out split in two when the PDF text is extracted.
  Font.registerHyphenationCallback((word) => [word])
  registered = true
}

/**
 * Loads the fonts a resume prints in and settles which character each of
 * their glyphs stands for. Call it before rendering, every time.
 *
 * A PDF stores shapes, plus a table from shapes back to characters, and that
 * table is all hiring software has to read the text. react-pdf fills it with
 * the characters each glyph had when the font first created it, and keeps the
 * font from one PDF to the next. Left alone, that goes wrong in two ways:
 *
 * - The dots of a ":" are "." glyphs. Embedding the ":" creates them with no
 *   character at all, so in the next PDF "jane.doe@example.com" is read as
 *   "jane doe@example com". Accented letters do the same to plain ones.
 * - Some fonts share a glyph between the ordinary space and the no-break one.
 *   If the no-break one comes first, every space in the PDF is read as it.
 *
 * Creating every glyph here first, from its own character, prevents both.
 */
export async function loadPdfFonts(resume: Resume): Promise<void> {
  const families = pdfFontFamilies(getResumeFont(resume.design.font), printedText(printableResume(resume)))
  const italic = getTemplate(resume.design.template).entry.subtitleStyle === 'italic'
  // The faces ResumeDocument uses, and no others: only those are sure to be available offline.
  const faces = FACES.filter(({ weight, style }) => style === 'normal' || (italic && weight === 400))
  await Promise.all(
    families.flatMap((fontFamily) =>
      faces.map(async ({ weight, style }) => {
        const descriptor = { fontFamily, fontWeight: weight, fontStyle: style }
        await Font.load(descriptor)
        const font = Font.getFont(descriptor).data
        if (!font) return
        for (const codePoint of [...font.characterSet].sort(byPlainness)) font.glyphForCodePoint(codePoint)
        // The no-break spaces ResumeDocument adds only matter to the layout: they read as ordinary ones.
        font.glyphForCodePoint(NO_BREAK_SPACE).codePoints = [SPACE]
      }),
    ),
  )
}
