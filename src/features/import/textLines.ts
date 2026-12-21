import { findDateRange, isBullet, SINGLE_DATE } from './patterns'

/**
 * Turns positioned text fragments (as pdf.js reports them) into lines of
 * text. Kept free of pdf.js itself so it can be tested with plain data.
 */

/** A run of text drawn at one position. Coordinates are in points, from the page's top-left corner. */
export interface TextFragment {
  text: string
  x: number
  /** Baseline, measured from the top of the page. */
  y: number
  width: number
  fontSize: number
  bold: boolean
  italic?: boolean
  /** Identifies the font on its page: a change of font inside a line separates its parts. */
  font?: string
  /** The address a link over this text opens. */
  link?: string
  /** An icon: it carries no text, but it separates what is on either side. */
  icon?: boolean
  /** Several spaces come before it, which people type to set things apart. */
  startsCell?: boolean
}

/** Text of one style within a cell, e.g. the bold title in "**Engineer**, Acme". */
export interface TextRun {
  text: string
  bold: boolean
  italic: boolean
  font: string
  link?: string
  /** More than a space comes before it, though not enough to start a cell. */
  apart?: boolean
}

/** A part of a line set apart by wide gaps, e.g. right-aligned dates. */
export interface TextCell {
  text: string
  x: number
  right: number
  /** The largest text in it. */
  fontSize: number
  runs: TextRun[]
  /** Sits in a narrow column of labels or dates to the left of the content. */
  gutter: boolean
}

/** Which column of the page a line was read from; a one-column page is all `main`. */
export type ColumnRole = 'main' | 'side'

export interface TextLine {
  /** The whole line, cells joined by a space. */
  text: string
  /** The text of each cell. A line without wide gaps has one. */
  segments: string[]
  cells: TextCell[]
  column: ColumnRole
  page: number
  x: number
  /** Right edge of the last fragment. */
  right: number
  /** Baseline from the top of the page. */
  y: number
  fontSize: number
  bold: boolean
}

/** Gaps wider than this many font sizes split a line into cells. */
const CELL_GAP = 1.2
/** Text of a clearly different size, and dates, need less room to stand apart. */
const DISTINCT_GAP = 0.35
/** Gaps wider than this are more than a space: tags drawn side by side, for one. */
const APART_GAP = 0.65
/** Gaps wider than this get a space if the text has none. */
const WORD_GAP = 0.12
/** Baselines closer than this (in font sizes) belong to the same line. */
export const BASELINE_TOLERANCE = 0.45

/** A filled shape or small image on the page, in the same coordinates as fragments (top of the box in `y`). */
export interface Shape {
  x: number
  y: number
  width: number
  height: number
}

/** A bullet is a dot or square between these sizes, in font sizes of its text. */
const BULLET_SIZE = { min: 0.15, max: 0.7 }
/** Widest gap between a bullet and its text, in font sizes. */
const BULLET_GAP = 2.5

/**
 * Bullets drawn as shapes (web pages printed to PDF, some Word files) carry
 * no text. A small dot or square just before the first text of a line
 * becomes a "•" fragment, so the line reads as a bullet like any other.
 * Several dots on one line are icons or rating dots, not bullets.
 */
export function addShapeBullets(fragments: readonly TextFragment[], shapes: readonly Shape[]): TextFragment[] {
  const visible = fragments.filter((fragment) => fragment.text.trim())
  const sameLine = (a: TextFragment, b: TextFragment) =>
    Math.abs(a.y - b.y) <= Math.max(a.fontSize, b.fontSize) * BASELINE_TOLERANCE

  // Each dot, with the text right after it.
  const dots: { shape: Shape; text: TextFragment }[] = []
  for (const shape of shapes) {
    const centerY = shape.y + shape.height / 2
    const right = shape.x + shape.width
    let text: TextFragment | null = null
    for (const fragment of visible) {
      const size = fragment.fontSize
      const isDot =
        Math.min(shape.width, shape.height) >= size * BULLET_SIZE.min &&
        Math.max(shape.width, shape.height) <= size * BULLET_SIZE.max &&
        Math.max(shape.width, shape.height) <= Math.min(shape.width, shape.height) * 2
      // Bullets sit between the baseline and the top of lowercase letters.
      const onLine = centerY <= fragment.y + size * 0.1 && centerY >= fragment.y - size * 0.8
      const gap = fragment.x - right
      if (isDot && onLine && gap >= -0.5 && gap <= size * BULLET_GAP && (!text || gap < text.x - right)) text = fragment
    }
    if (text) dots.push({ shape, text })
  }

  const bullets = new Map<TextFragment, Shape>()
  for (const { shape, text } of dots) {
    const alone = dots.filter((dot) => sameLine(dot.text, text)).length === 1
    // Text just before the dot means it sits inside a line rather than starting it.
    const startsLine = !visible.some(
      (fragment) => sameLine(fragment, text) && fragment.x < shape.x && fragment.x > shape.x - text.fontSize * 3,
    )
    if (alone && startsLine) bullets.set(text, shape)
  }

  return fragments.flatMap((fragment) => {
    const shape = bullets.get(fragment)
    if (!shape) return [fragment]
    const bullet: TextFragment = { ...fragment, text: '•', x: shape.x, width: shape.width, bold: false }
    return [bullet, fragment]
  })
}

/** Letter-spaced text, as many headings are, comes out as "E X P E R I E N C E", or "S U M M A RY" where two letters sit close. */
export function isLetterSpaced(text: string): boolean {
  const parts = text.trim().split(/\s+/)
  const single = parts.filter((part) => part.length === 1).length
  return parts.length >= 2 && single >= parts.length * 0.6 && parts.every((part) => part.length <= 3) && /(?:^|\s)\p{L}(?:\s|$)/u.test(text)
}

/**
 * Closes letter-spaced text. `drawn` is the text as the page draws it, where
 * the only spaces are the real ones: it tells that "S A L E S L E A D" is two
 * words, and that "A B" is meant that way. Without it, the letters are joined
 * when there are enough of them to be sure.
 */
export function closeLetterSpacing(text: string, drawn = ''): string {
  if (!isLetterSpaced(text)) return text
  const letters = text.replace(/\s/g, '')
  const pattern = [...letters].map((letter) => letter.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')).join('\\s*')
  const original = new RegExp(pattern, 'u').exec(drawn)?.[0].replace(/\s+/g, ' ')
  return original ?? (letters.length >= 4 && /\p{L} \p{L} \p{L}/u.test(text) ? letters : text)
}

/** Text fragments ready to be placed: without whitespace-only ones, and apart where several spaces act as a separator. */
export function visibleFragments(fragments: readonly TextFragment[]): TextFragment[] {
  const visible: TextFragment[] = []
  let spaced = false
  for (const fragment of fragments) {
    if (!fragment.text.trim()) {
      spaced = true
      continue
    }
    const charWidth = fragment.width / fragment.text.length
    for (const part of fragment.text.matchAll(/\S(?:.*?\S)??(?=\s{3,}|\s*$)/gu)) {
      const apart = part.index > 0 && /\s{3}$/.test(fragment.text.slice(0, part.index))
      const isWhole = part[0].length === fragment.text.trim().length
      // Keep a space that pdf.js reported on its own, however narrow it is.
      const lead = (spaced || (!apart && /^\s/.test(fragment.text))) && !apart ? ' ' : ''
      const tail = /\s$/.test(fragment.text) && part.index + part[0].length === fragment.text.trimEnd().length ? ' ' : ''
      visible.push(
        isWhole
          ? { ...fragment, text: `${lead}${part[0]}${tail}` }
          : { ...fragment, text: part[0], x: fragment.x + part.index * charWidth, width: part[0].length * charWidth, startsCell: apart },
      )
      spaced = false
    }
  }
  return visible
}

/** Builds a line from the fragments on one baseline, sorted from left to right. */
export function buildLine(
  fragments: readonly TextFragment[],
  { page, column = 'main', gutter = null }: { page: number; column?: ColumnRole; gutter?: number | null },
): TextLine | null {
  const cells: TextCell[] = []
  let previous: TextFragment | null = null
  let separated = false

  for (const fragment of fragments) {
    if (fragment.icon) {
      separated = true
      continue
    }
    const gap = previous ? fragment.x - (previous.x + previous.width) : 0
    const size = Math.max(previous?.fontSize ?? 0, fragment.fontSize, 1)
    const smaller = Math.max(Math.min(previous?.fontSize ?? size, fragment.fontSize), 1)
    const printed = fragment.text.trim()
    const isDistinct = size / smaller > 1.25 || findDateRange(printed) === printed || SINGLE_DATE.test(printed)
    const crossesGutter = previous && gutter !== null && previous.x < gutter - 1 && fragment.x >= gutter - 1
    let cell = cells.at(-1)
    // A bullet belongs to its text, however far it hangs out.
    const isMarker = cell !== undefined && isBullet(`${cell.runs.map((run) => run.text).join('').trim()} `) && cell.runs.length === 1 && cell.runs[0]!.text.trim().length <= 3
    const isApart = gap > smaller * CELL_GAP || (isDistinct && gap > smaller * DISTINCT_GAP && !/[(–—-]\s*$/.test(cell?.runs.at(-1)?.text ?? ''))
    if (!cell || separated || fragment.startsCell || (isApart && !isMarker) || crossesGutter) {
      cell = { text: '', x: fragment.x, right: 0, fontSize: 0, runs: [], gutter: gutter !== null && fragment.x < gutter - 1 }
      cells.push(cell)
    }
    separated = false

    const run = cell.runs.at(-1)
    const needsSpace = run && gap > size * WORD_GAP && !/\s$/.test(run.text) && !/^\s/.test(fragment.text)
    const text = needsSpace ? ` ${fragment.text}` : fragment.text
    const style = { bold: fragment.bold, italic: fragment.italic ?? false, font: fragment.font ?? '' }
    const apart = run !== undefined && gap > size * APART_GAP
    if (run && !apart && run.bold === style.bold && run.italic === style.italic && run.font === style.font && run.link === fragment.link) {
      run.text += text
    } else {
      cell.runs.push({ text, ...style, ...(fragment.link ? { link: fragment.link } : {}), ...(apart ? { apart } : {}) })
    }
    cell.right = fragment.x + fragment.width
    cell.fontSize = Math.max(cell.fontSize, fragment.fontSize)
    previous = fragment
  }

  for (const cell of cells) cell.text = cleanText(cell.runs.map((run) => run.text).join(''))
  const filled = cells.filter((cell) => cell.text)
  const first = filled[0]
  if (!first) return null

  // Font size and weight of the line follow the majority of its characters.
  let boldChars = 0
  let totalChars = 0
  const sizeWeights = new Map<number, number>()
  for (const fragment of fragments) {
    const chars = fragment.icon ? 0 : fragment.text.trim().length
    totalChars += chars
    if (fragment.bold) boldChars += chars
    const size = Math.round(fragment.fontSize * 2) / 2
    sizeWeights.set(size, (sizeWeights.get(size) ?? 0) + chars)
  }
  const fontSize = [...sizeWeights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10

  return {
    text: filled.map((cell) => cell.text).join(' '),
    segments: filled.map((cell) => cell.text),
    cells: filled,
    column,
    page,
    x: first.x,
    right: Math.max(...filled.map((cell) => cell.right)),
    y: fragments[0]!.y,
    fontSize,
    bold: boldChars * 2 > totalChars,
  }
}

/**
 * LaTeX fonts without a character map leave the codes of the T1 encoding,
 * where these punctuation marks and ligatures take the place of control
 * characters. U+0088 is the bullet of its companion symbol font.
 */
const T1_CONTROLS: Record<string, string> = {
  '\u000F': '•', '\u0010': '“', '\u0011': '”', '\u0012': '„', '\u0013': '«', '\u0014': '»', '\u0015': '–', '\u0016': '—',
  '\u0088': '•', '\u001B': 'ff', '\u001C': 'fi', '\u001D': 'fl', '\u001E': 'ffi', '\u001F': 'ffl',
}

export function restoreControls(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u000F-\u0016\u001B-\u001F\u0088]/g, (control) => T1_CONTROLS[control] ?? ' ')
}

/** Collapses whitespace and drops invisible characters. */
export function cleanText(text: string): string {
  return text
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const PAGE_NUMBER = /^(?:(?:page|pagina|p[áa]gina|seite|pag?\.?)\s*)?\d{1,3}(?:\s*(?:of|\/|di|de|von|sur)\s*\d{1,3})?$/i
/** Footers that generators add: "Jane Doe - Page 1", "Jane Doe - Page 1 of 2", "Last updated in May 2024", "© European Union, 2002-2024". */
const FOOTER =
  /(?:\b(?:page|pagina|p[áa]gina|seite)\s+\d{1,3}(?:\s*(?:of|\/|di|de|von|sur)\s*\d{1,3})?$)|^(?:page|pagina|p[áa]gina|seite)\s+\d{1,3}\s*[-–—|·]|^(?:last updated|ultimo aggiornamento)\b|^©|©\s*(?:european union|unione europea)/i

/** A page count at the end of a footer that also says something else: "jane@doe.com   1/2". */
function dropPageCount(line: TextLine, pageCount: number): TextLine {
  const last = line.cells.at(-1)
  if (!last || line.cells.length < 2 || last.text.replace(/\s/g, '') !== `${line.page}/${pageCount}`) return line
  const cells = line.cells.slice(0, -1)
  const segments = cells.map((cell) => cell.text)
  return { ...line, cells, segments, text: segments.join(' '), right: cells.at(-1)!.right }
}

/**
 * Drops page furniture: page numbers, and running headers or footers that
 * repeat on every page (often the name, or "Curriculum vitae").
 */
export function removePageFurniture(lines: readonly TextLine[], pageCount: number): TextLine[] {
  const withoutNumbers = lines.map((line) => dropPageCount(line, pageCount)).filter((line) => !PAGE_NUMBER.test(line.text) && !FOOTER.test(line.text))
  if (pageCount < 2) return withoutNumbers

  const pagesByText = new Map<string, Set<number>>()
  for (const line of withoutNumbers) {
    const key = line.text.toLowerCase()
    const pages = pagesByText.get(key) ?? new Set<number>()
    pages.add(line.page)
    pagesByText.set(key, pages)
  }
  const seen = new Set<string>()
  return withoutNumbers.filter((line) => {
    const key = line.text.toLowerCase()
    const repeated = (pagesByText.get(key)?.size ?? 0) === pageCount
    // Keep the first occurrence: on page one it may well be the real name.
    if (!repeated) return true
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
