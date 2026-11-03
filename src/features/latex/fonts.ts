import type { ResumeFont } from '../resume/design/fonts'
import { PACKAGES, subsetFor, type Subset } from '../export/fontCoverage'

/**
 * The resume fonts in LaTeX: the same @fontsource files the sheet uses,
 * one family per script. XeTeX doesn't fall back to another file for a
 * character the current one lacks, so text is split into runs by script
 * and each run is set in the file that has it (see fontCoverage.ts).
 */

/** An @fontsource font file, such as "inter-latin-700-italic.woff" in the "inter" package. */
export interface FontFile {
  packageName: string
  fileName: string
}

const FACES = [
  { weight: 400, style: 'normal', series: 'm', shape: 'n' },
  { weight: 400, style: 'italic', series: 'm', shape: 'it' },
  { weight: 700, style: 'normal', series: 'b', shape: 'n' },
  { weight: 700, style: 'italic', series: 'b', shape: 'it' },
] as const

/** The LaTeX family of one script's files. */
export function texFamily(subset: Subset): string {
  return subset === 'latin' ? 'resumy' : `resumy-${subset}`
}

/** Where a font file is saved for XeTeX, next to the document: XeTeX reads TrueType, not WOFF. */
export function texFontPath(file: FontFile): string {
  return `fonts/${file.fileName.replace(/\.woff$/, '.ttf')}`
}

function fontFile(font: ResumeFont, subset: Subset, face: (typeof FACES)[number]): FontFile {
  const packageName = PACKAGES[font.id].name
  return { packageName, fileName: `${packageName}-${subset}-${face.weight}-${face.style}.woff` }
}

/** Every file of the scripts a document uses: regular, italic, bold and bold italic. */
export function fontFiles(font: ResumeFont, subsets: readonly Subset[]): FontFile[] {
  return subsets.flatMap((subset) => FACES.map((face) => fontFile(font, subset, face)))
}

/**
 * The preamble lines that declare the font. Ligatures are off: some ATS
 * software reads "fi" drawn as one glyph as an odd character.
 */
export function declareFonts(font: ResumeFont, subsets: readonly Subset[]): string {
  const lines: string[] = []
  for (const subset of subsets) {
    const family = texFamily(subset)
    lines.push(`\\DeclareFontFamily{TU}{${family}}{}`)
    for (const face of FACES) {
      lines.push(`\\DeclareFontShape{TU}{${family}}{${face.series}}{${face.shape}}{<-> "[${texFontPath(fontFile(font, subset, face))}]:-liga;-clig"}{}`)
    }
    // LaTeX's \bfseries asks for bold extended; the bold files serve it.
    for (const shape of ['n', 'it']) lines.push(`\\DeclareFontShape{TU}{${family}}{bx}{${shape}}{<->ssub * ${family}/b/${shape}}{}`)
  }
  return lines.join('\n')
}

export interface ScriptRun {
  subset: Subset
  text: string
}

/**
 * The text in runs of the same script file. Each file holds only its
 * script (spaces and punctuation are in the Latin one), so every character
 * goes to the first file that has it. A character no file has stays in the
 * Latin run: the download warns about those first (see unsupportedCharacters).
 */
export function scriptRuns(font: ResumeFont, text: string): ScriptRun[] {
  const runs: ScriptRun[] = []
  for (const char of text) {
    const subset = subsetFor(font, char) ?? 'latin'
    const last = runs.at(-1)
    if (last?.subset === subset) last.text += char
    else runs.push({ subset, text: char })
  }
  return runs
}
