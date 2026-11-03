import type { FontId } from '../model/types'

export interface ResumeFont {
  id: FontId
  label: string
  /** CSS family name, as declared by @fontsource. */
  family: string
  category: 'sans-serif' | 'serif'
  /**
   * Height above and depth below the baseline, in em: the font's vertical
   * metrics, which browsers use to place text in its line. The PDF places
   * lines the same way, so they sit where the sheet shows them.
   */
  ascent: number
  descent: number
}

export const RESUME_FONTS: readonly ResumeFont[] = [
  { id: 'source-sans', label: 'Source Sans', family: 'Source Sans 3', category: 'sans-serif', ascent: 1.024, descent: 0.4 },
  { id: 'inter', label: 'Inter', family: 'Inter', category: 'sans-serif', ascent: 0.9688, descent: 0.2412 },
  { id: 'nunito-sans', label: 'Nunito Sans', family: 'Nunito Sans', category: 'sans-serif', ascent: 1.011, descent: 0.353 },
  { id: 'source-serif', label: 'Source Serif', family: 'Source Serif 4', category: 'serif', ascent: 1.036, descent: 0.335 },
  { id: 'eb-garamond', label: 'EB Garamond', family: 'EB Garamond', category: 'serif', ascent: 1.007, descent: 0.298 },
]

export function getResumeFont(id: FontId): ResumeFont {
  return RESUME_FONTS.find((font) => font.id === id) ?? RESUME_FONTS[0]!
}

export function isFontId(value: unknown): value is FontId {
  return RESUME_FONTS.some((font) => font.id === value)
}

/** A CSS `font-family` value with a generic fallback. */
export function fontStack(font: ResumeFont): string {
  return `'${font.family}', ${font.category}`
}
