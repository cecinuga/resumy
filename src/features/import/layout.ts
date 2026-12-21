import { matchFieldLabel } from './fieldLabels'
import { matchHeading } from './headings'
import { findDateRange, isContactDetail, isDatePart, isPlaceName, isUpperCase, SINGLE_DATE } from './patterns'
import { BASELINE_TOLERANCE, buildLine, visibleFragments, type ColumnRole, type TextFragment, type TextLine } from './textLines'

/**
 * Puts the text of a page in reading order. A PDF draws text in any order it
 * likes, so the order comes from the page itself: a vertical band that no text
 * crosses separates two columns. What the columns hold tells how to read them:
 *
 * - a sidebar next to the main text is read on its own, after the main text;
 * - a narrow column of dates, labels or section names is a "gutter", read
 *   together with the content beside it, row by row;
 * - entries printed side by side, as a grid of schools often is, are read one after the other;
 * - anything else (such as right-aligned dates) is simply part of its line.
 */

/** Words drawn next to each other, the smallest piece the layout works with. */
interface Piece {
  fragments: TextFragment[]
  text: string
  x: number
  right: number
  y: number
  size: number
  bold: boolean
}

interface PageText {
  main: TextLine[]
  side: TextLine[]
}

/** Gaps narrower than this (in font sizes) are ordinary spaces. */
const PIECE_GAP = 0.6
/** How far left edges may stray (in points) and still line up. */
const ALIGNED = 2
/** Column positions worth trying on a page. */
const MAX_CANDIDATES = 16
/** Columns inside columns stop here. */
const MAX_DEPTH = 4

/** Reads one page; `known` carries what the pages before it showed, and gains what this one does. */
export function arrangePage(fragments: readonly TextFragment[], page: number, known: KnownSplits = { columns: [], gutters: [] }): PageText {
  return arrange(toPieces(visibleFragments(fragments)), { page, ...known, column: 'main' }, 0)
}

/** Where earlier pages split, since the last page of a resume often has too little text to tell. */
export interface KnownSplits {
  columns: number[]
  gutters: number[]
}

interface Context extends KnownSplits {
  page: number
  column: ColumnRole
}

function arrange(pieces: Piece[], context: Context, depth: number): PageText {
  if (pieces.length === 0) return { main: [], side: [] }
  const band = depth < MAX_DEPTH ? findBand(pieces, context) : null
  if (!band) return { main: toLines(pieces, context), side: [] }

  const above = arrange(pieces.filter((piece) => piece.y < band.top), context, depth + 1)
  const below = arrange(pieces.filter((piece) => piece.y > band.bottom), context, depth + 1)
  const inside = pieces.filter((piece) => piece.y >= band.top && piece.y <= band.bottom)

  let here: PageText
  if (band.kind === 'gutter') {
    if (!context.gutters.some((x) => Math.abs(x - band.x) <= ALIGNED)) context.gutters.push(band.x)
    here = { main: readGutter(inside, band.x, context), side: [] }
  } else if (band.kind === 'grid') {
    const [left, right] = [inside.filter((piece) => piece.x < band.x - 1), inside.filter((piece) => piece.x >= band.x - 1)]
    here = { main: [left, right].flatMap((side) => arrange(side, context, depth + 1).main), side: [] }
  } else {
    if (!context.columns.some((x) => Math.abs(x - band.x) <= ALIGNED)) context.columns.push(band.x)
    const left = inside.filter((piece) => piece.x < band.x - 1)
    const right = inside.filter((piece) => piece.x >= band.x - 1)
    const [wide, narrow] = textLength(left) > textLength(right) ? [left, right] : [right, left]
    const main = arrange(wide, context, depth + 1)
    const side = arrange(narrow, { ...context, column: 'side' }, depth + 1)
    here = { main: main.main, side: [...main.side, ...side.main, ...side.side] }
  }
  return { main: [...above.main, ...here.main, ...below.main], side: [...above.side, ...here.side, ...below.side] }
}

/* ---------- Pieces and rows ---------- */

const textLength = (pieces: readonly Piece[]) => pieces.reduce((sum, piece) => sum + piece.text.length, 0)

/** Groups items into rows of (nearly) the same baseline, top to bottom, each sorted from left to right. */
function toRows<T extends { x: number; y: number }>(items: readonly T[], sizeOf: (item: T) => number): T[][] {
  const rows: { y: number; size: number; items: T[] }[] = []
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1)
    const size = sizeOf(item)
    // The smaller text sets the tolerance: a large name must not swallow the line under it.
    if (row && item.y - row.y <= Math.max(Math.min(row.size, size), 4) * BASELINE_TOLERANCE) {
      row.items.push(item)
      row.size = Math.max(row.size, size)
    } else rows.push({ y: item.y, size, items: [item] })
  }
  return rows.map((row) => row.items.sort((a, b) => a.x - b.x))
}

function toPieces(fragments: readonly TextFragment[]): Piece[] {
  const pieces: Piece[] = []
  for (const row of toRows(fragments, (fragment) => fragment.fontSize)) {
    let piece: Piece | null = null
    for (const fragment of row) {
      const right = fragment.x + fragment.width
      // Text of the same size on another baseline is another line, however close; only super- and subscripts are smaller.
      const [size, smaller] = piece ? [Math.max(piece.size, fragment.fontSize), Math.min(piece.size, fragment.fontSize)] : [0, 0]
      const isOffset = piece !== null && Math.abs(fragment.y - piece.y) > size * 0.25 && smaller > size * 0.8
      if (piece && !isOffset && fragment.x - piece.right <= size * PIECE_GAP) {
        piece.fragments.push(fragment)
        piece.text += fragment.icon ? ' ' : fragment.text
        piece.right = Math.max(piece.right, right)
        piece.size = Math.max(piece.size, fragment.fontSize)
        piece.bold &&= fragment.bold
      } else {
        piece = { fragments: [fragment], text: fragment.icon ? '' : fragment.text, x: fragment.x, right, y: fragment.y, size: fragment.fontSize, bold: fragment.bold }
        pieces.push(piece)
      }
    }
  }
  for (const piece of pieces) piece.text = piece.text.replace(/\s+/g, ' ').trim()
  return pieces
}

function rowsOf(pieces: readonly Piece[]): Piece[][] {
  return toRows(pieces, (piece) => piece.size)
}

function toLines(pieces: readonly Piece[], { page, column }: Context, gutter: number | null = null): TextLine[] {
  return rowsOf(pieces).flatMap((row) => buildLine(row.flatMap((piece) => piece.fragments), { page, column, gutter }) ?? [])
}

/* ---------- Finding columns ---------- */

interface Band {
  /** Left edge of the right-hand column. */
  x: number
  top: number
  bottom: number
  kind: 'columns' | 'gutter' | 'grid'
}

/** The band that explains the most of the page: columns first, then gutters. */
function findBand(pieces: readonly Piece[], known: KnownSplits): Band | null {
  const byHeight = [...pieces].sort((a, b) => a.y - b.y)
  let best: { band: Band; weight: number } | null = null
  for (const x of candidateEdges(pieces)) {
    for (const stretch of clearStretches(byHeight, x)) {
      const left = stretch.filter((piece) => piece.x < x - 1)
      const right = stretch.filter((piece) => piece.x >= x - 1)
      const kind = classify(left, right, x, known)
      const grid = kind === 'columns' ? null : findGrid(left, right)
      if (grid && (!best || best.weight < 500_000)) best = { band: { x, ...grid, kind: 'grid' }, weight: 500_000 }
      if (!kind || grid) continue
      const weight = (kind === 'columns' ? 1_000_000 : 0) + Math.min(textLength(left), textLength(right)) + stretch.length
      if (!best || weight > best.weight) best = { band: { x, top: stretch[0]!.y, bottom: stretch.at(-1)!.y, kind }, weight }
    }
  }
  return best?.band ?? null
}

/** Left edges that several pieces share, other than the left margin. */
function candidateEdges(pieces: readonly Piece[]): number[] {
  const edges = pieces.map((piece) => piece.x).sort((a, b) => a - b)
  const margin = edges[0]!
  const clusters: { x: number; count: number }[] = []
  for (const x of edges) {
    const cluster = clusters.at(-1)
    if (cluster && x - cluster.x <= ALIGNED) cluster.count += 1
    else clusters.push({ x, count: 1 })
  }
  return clusters
    .filter(({ x, count }) => count >= 2 && x > margin + 20)
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_CANDIDATES)
    .map(({ x }) => x)
}

/** The stretches of the page where no text crosses `x`, top to bottom. */
function clearStretches(byHeight: readonly Piece[], x: number): Piece[][] {
  const stretches: Piece[][] = [[]]
  for (const piece of byHeight) {
    // A long address may stick out of its sidebar without closing it.
    const sticksOut = piece.right - x < (piece.right - piece.x) * 0.3 && !piece.text.includes(' ') && isContactDetail(piece.text)
    if (piece.x < x - 1 && piece.right > x + 1 && !sticksOut) stretches.push([])
    else stretches.at(-1)!.push(piece)
  }
  return stretches.filter((stretch) => stretch.length >= 4)
}

interface Side {
  rows: { text: string; y: number; size: number; bold: boolean; x: number; right: number }[]
  headings: Set<number>
  contacts: number
}

function describe(pieces: readonly Piece[]): Side {
  const rows = rowsOf(pieces).map((row) => ({
    text: row.map((piece) => piece.text).join(' ').trim(),
    y: row[0]!.y,
    size: Math.max(...row.map((piece) => piece.size)),
    bold: row.every((piece) => piece.bold),
    x: row[0]!.x,
    right: row.at(-1)!.right,
  }))
  const emphasis = (row: Side['rows'][number]) => row.size + (row.bold ? 1 : 0) + (isUpperCase(row.text) ? 1 : 0)
  const plain = rows.map(emphasis).sort((a, b) => a - b)[Math.floor(rows.length / 2)] ?? 0
  const headings = new Set<number>()
  rows.forEach((row, index) => {
    if (matchHeading(row.text) && emphasis(row) > plain + 0.4) headings.add(index)
  })
  return { rows, headings, contacts: rows.filter((row) => isContactDetail(row.text)).length }
}

const isDateText = (text: string) => findDateRange(text) !== null || SINGLE_DATE.test(text) || isDatePart(text)
const near = (a: { y: number; size: number }, b: { y: number; size: number }) =>
  Math.abs(a.y - b.y) <= Math.max(a.size, b.size) * BASELINE_TOLERANCE

/** What the text on either side of a clear band is: independent columns, a gutter with its content, or neither. */
function classify(left: Piece[], right: Piece[], x: number, known: KnownSplits): Band['kind'] | null {
  if (left.length < 2 || right.length < 2) return null
  const [l, r] = [describe(left), describe(right)]
  if (l.rows.length >= 2 && r.rows.length >= 2) {
    const [wide, narrow] = textLength(left) > textLength(right) ? [l, r] : [r, l]
    // A column has section headings of its own with text under them, not just dates.
    const ownSections = [...narrow.headings].filter((index) => {
      const next = narrow.rows[index + 1]
      return next && !narrow.headings.has(index + 1) && !isDateText(next.text)
    }).length
    const sidebar = ownSections > 0 || narrow.contacts >= 2
    if (sidebar && wide.headings.size > 0) return 'columns'
    // Same column position as on an earlier page, and it still isn't a column of dates.
    const continues = known.columns.some((column) => Math.abs(column - x) <= ALIGNED)
    if (continues && narrow.rows.filter((row) => !isDateText(row.text)).length * 2 > narrow.rows.length) return 'columns'
  }

  // A gutter is narrow, sparse, and its rows start level with rows of the content.
  const width = Math.max(...right.map((piece) => piece.right)) - Math.min(...left.map((piece) => piece.x))
  const gutterWidth = Math.max(...left.map((piece) => piece.right)) - Math.min(...left.map((piece) => piece.x))
  if (gutterWidth > width * 0.55) return null
  const level = l.rows.filter((row) => r.rows.some((other) => near(row, other)))
  if (level.length > 0 && known.gutters.some((gutter) => Math.abs(gutter - x) <= ALIGNED)) return 'gutter'
  if (l.rows.length > r.rows.length * 1.6 + 2) return null
  // Dates and places on the right are the end of their lines, not content with labels.
  if (r.rows.filter((row) => isDateText(row.text) || isPlaceName(row.text)).length * 2 > r.rows.length) return null
  const starts = r.rows.filter((row) => Math.abs(row.x - x) <= ALIGNED).length
  if (starts < r.rows.length * 0.35) return null
  const labels = level.filter((row) => isDateText(row.text) || matchFieldLabel(row.text) !== null || matchHeading(row.text) || row.text.length <= 28)
  return level.length >= 2 && labels.length >= level.length * 0.6 ? 'gutter' : null
}

/** Entries side by side: level rows of the same look, then the rest of each, both with dates of their own. */
function findGrid(left: Piece[], right: Piece[]): { top: number; bottom: number } | null {
  const [l, r] = [describe(left), describe(right)]
  const levelWith = (row: Side['rows'][number], others: Side) => others.rows.find((other) => near(row, other))
  const last = l.rows.findLastIndex((row) => levelWith(row, r))
  // Up from there for as long as both sides go on.
  let first = last
  while (first > 0 && levelWith(l.rows[first - 1]!, r) && l.rows[first]!.y - l.rows[first - 1]!.y <= l.rows[first]!.size * 2.5) first -= 1
  const [start, other] = [l.rows[first], l.rows[first] && levelWith(l.rows[first]!, r)]
  if (!start || !other || start.size !== other.size || start.bold !== other.bold || isDateText(other.text) || matchHeading(start.text)) return null

  const top = Math.min(start.y, other.y) - 0.1
  let bottom = l.rows[last]!.y + 0.1
  // One side may take a line or two more than the other.
  for (const row of [...l.rows, ...r.rows].sort((x, y) => x.y - y.y)) if (row.y > bottom && row.y - bottom <= row.size * 1.6 && !matchHeading(row.text)) bottom = row.y + 0.1
  const isFilled = ({ rows }: Side) => {
    const own = rows.filter((row) => row.y > top && row.y < bottom)
    return own.some((row) => findDateRange(row.text) !== null) && own.filter((row) => !isDateText(row.text)).length * 2 >= own.length
  }
  return isFilled(l) && isFilled(r) ? { top, bottom } : null
}

/* ---------- Gutters ---------- */

/** Reads a gutter with its content: each label or date opens the row it stands next to. */
function readGutter(pieces: readonly Piece[], x: number, context: Context): TextLine[] {
  const content = toLines(pieces.filter((piece) => piece.x >= x - 1), context, x)
  const labels = joinWrappedLabels(toLines(pieces.filter((piece) => piece.x < x - 1), context, x))

  // Section names beside their content, unless headings on rows of their own show that these are mere labels.
  const rowOf = (label: TextLine) => content.find((line) => sameRow(label, line)) ?? null
  const named = labels.filter((label) => matchHeading(label.text))
  const namesSections = named.length >= 2 && named.every(rowOf)

  const lines = [...content]
  let open: { label: TextLine; row: TextLine } | null = null
  for (const label of labels) {
    // A place under the dates belongs to the same row.
    if (open && label.y - open.label.y <= label.fontSize * 3.2 && isDateText(open.label.text) && isPlaceName(label.text) && !matchHeading(label.text) && label.fontSize <= open.label.fontSize + 0.5) {
      open.row.cells.splice(open.row.cells.filter((cell) => cell.gutter).length, 0, ...label.cells)
      refresh(open.row)
      continue
    }
    const row = rowOf(label)
    if (row && !(namesSections && matchHeading(label.text)) && !row.cells[0]!.gutter) {
      row.cells.unshift(...label.cells)
      refresh(row)
      open = { label, row }
    } else {
      for (const cell of label.cells) cell.gutter = false
      const at = lines.findIndex((other) => other.y > label.y - label.fontSize * BASELINE_TOLERANCE)
      lines.splice(at === -1 ? lines.length : at, 0, label)
      open = null
    }
  }
  return lines
}

const isAddress = (line: TextLine) => isContactDetail(line.text) || line.cells.some((cell) => cell.runs.some((run) => run.link))

/** "Jul 2016–Feb" + "2020", "Main tasks and" + "responsibilities", "Work" + "Experience": narrow columns wrap a lot. */
function joinWrappedLabels(labels: readonly TextLine[]): TextLine[] {
  const joined: { label: TextLine; bottom: number }[] = []
  for (const label of labels) {
    const open = joined.at(-1)
    if (open && label.y - open.bottom <= label.fontSize * 1.9) {
      const text = `${open.label.text} ${label.text}`
      const range = findDateRange(text)
      const completes =
        (isDatePart(text) && range !== null && range !== findDateRange(open.label.text) && !SINGLE_DATE.test(open.label.text)) ||
        (isDatePart(text) && /^\p{L}+$|[-–—]$/u.test(open.label.text)) ||
        (/^\p{Ll}/u.test(label.text) && !isAddress(label) && !isAddress(open.label) && !isDateText(label.text) && (!matchHeading(open.label.text) || matchHeading(text) !== null)) ||
        (matchFieldLabel(open.label.text) === null && matchFieldLabel(label.text) === null && matchFieldLabel(text) !== null) ||
        (!matchHeading(open.label.text) && !matchHeading(label.text) && matchHeading(text) !== null)
      if (completes) {
        extend(open.label, label)
        open.bottom = label.y
        continue
      }
    }
    joined.push({ label, bottom: label.y })
  }
  return joined.map(({ label }) => label)
}

function sameRow(a: TextLine, b: TextLine): boolean {
  return Math.abs(a.y - b.y) <= Math.max(a.fontSize, b.fontSize) * BASELINE_TOLERANCE
}

/** Appends the text of `more` to the last cell of `line`. */
function extend(line: TextLine, more: TextLine): void {
  const cell = line.cells.at(-1)!
  cell.runs.at(-1)!.text += ` ${more.text}`
  cell.text += ` ${more.text}`
  cell.right = Math.max(cell.right, more.right)
  refresh(line)
}

function refresh(line: TextLine): void {
  line.segments = line.cells.map((cell) => cell.text)
  line.text = line.segments.join(' ')
  line.x = line.cells[0]!.x
}
