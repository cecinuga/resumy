import { findDateRange, hasDate, isBullet, URL_PATTERN, wordCount } from './patterns'
import type { ColumnRole, TextLine } from './textLines'

/**
 * Tells wrapped lines from new ones. A PDF has no paragraphs, only lines, but
 * text wraps for one reason: the next word didn't fit. So when the first word
 * of a line would have fitted at the end of the line above, somebody started
 * a new line on purpose.
 */

/** How the text of each column runs. */
export type Flow = Record<ColumnRole, ColumnFlow>

interface ColumnFlow {
  /** Where lines end when they are full. */
  right: number
  /** Whether there is enough running text to be sure of that. */
  hasProse: boolean
  /** The tightest distance between lines, by font size: that of the lines within a paragraph. */
  leading: ReadonlyMap<number, number>
}

export function measureFlow(lines: readonly TextLine[]): Flow {
  const measure = (column: ColumnRole): ColumnFlow => {
    const own = lines.filter((line) => line.column === column)
    // Prose shows where the column ends; a web address may stick out of it.
    const prose = own.filter((line) => line.cells.length === 1 && wordCount(line.text) >= 5)
    const pool = prose.length >= 2 ? prose : own.filter((line) => !line.text.match(URL_PATTERN))
    const rights = (pool.length ? pool : own).map((line) => line.right).sort((a, b) => a - b)
    const leading = new Map<number, number>()
    own.forEach((line, index) => {
      const above = own[index - 1]
      if (!above || above.page !== line.page || above.fontSize !== line.fontSize || Math.abs(above.x - line.x) > line.fontSize * 3) return
      const distance = line.y - above.y
      if (distance >= line.fontSize * 0.95) leading.set(line.fontSize, Math.min(leading.get(line.fontSize) ?? Infinity, distance))
    })
    return { right: rights[Math.floor((rights.length - 1) * 0.97)] ?? 0, hasProse: prose.length >= 3, leading }
  }
  return { main: measure('main'), side: measure('side') }
}

/** Whether there is more room above `line` than between the lines of a paragraph. */
export function isSetApart(line: TextLine, above: TextLine, flow: Flow): boolean {
  const leading = flow[line.column].leading.get(line.fontSize)
  return leading !== undefined && line.page === above.page && line.y - above.y > leading * 1.03 + 0.4
}

/** An item that later lines may continue. */
export interface OpenItem {
  /** First line of the item; for bullets it carries the marker. */
  start: TextLine
  last: TextLine
  bullet: boolean
}

export const openItem = (line: TextLine): OpenItem => ({ start: line, last: line, bullet: isBullet(line.text) })

/** Whether the first word of `next` was too long for the end of `line`. */
export function wouldNotFit(line: TextLine, next: TextLine, flow: Flow): boolean {
  const cell = next.cells[0]
  if (!cell) return false
  const [word = ''] = cell.text.split(' ')
  const charWidth = (cell.right - cell.x) / Math.max(cell.text.length, 1)
  const lastCell = line.cells.at(-1)!
  return lastCell.right + (word.length + 1) * charWidth > flow[line.column].right + next.fontSize * 0.25
}

const opensParenthesis = (text: string) => text.lastIndexOf('(') > text.lastIndexOf(')')
/** Nobody ends a line on purpose with these. */
const UNFINISHED = /(?:[,&/(]|\p{L}-|\s(?:and|or|of|the|to|for|with|in|a|an|e|ed|di|del|della|dei|delle|con|per|il|la|le|un|una|y|de|para|con|et|du|des|pour|und|der|die|von|mit|für))$/iu

/** Whether a text plainly goes on: "Canales y", "Univer-". */
export const breaksOff = (text: string): boolean => UNFINISHED.test(text)

/** Whether `line` is the wrapped continuation of the item above it. */
export function continuesItem(line: TextLine, open: OpenItem, flow: Flow): boolean {
  const { last, start } = open
  if (isBullet(line.text) || line.cells.length > 1 || line.column !== last.column) return false
  if (Math.abs(line.fontSize - last.fontSize) > 0.75 || (line.bold && !last.bold)) return false
  if (hasDate(line.text) || (findDateRange(line.text) && !findDateRange(last.text) && wordCount(line.text) < 8)) return false
  if (line.page === last.page && line.y - last.y > line.fontSize * 2.2) return false
  if (/^\p{Ll}/u.test(line.text) || opensParenthesis(last.text)) return true
  if (isSetApart(line, last, flow)) return false
  if (UNFINISHED.test(last.text)) return line.x >= start.x - 1
  // Bullets usually indent the lines that follow. When they don't, a finished sentence ends the bullet.
  const hangs = line.x > start.x + 1 || (line.x >= start.x - 1 && (!open.bullet || !/[.!?;:]$/.test(last.text)))
  return hangs && wouldNotFit(last, line, flow)
}

/** First halves of compounds that keep their hyphen when a line breaks at it: "double-" + "entry". */
const COMPOUND = new RegExp(
  `(?:^|[\\s(/-])(?:${(
    'self all anti backend frontend best bi built business client clinical cloud code computer cost cross customer cutting data day decision ' +
    'design detail double early end entry event face fast first five follow four front full fund half hands hard high ' +
    'home human industry large launch leading level light long low machine market medium mid mission mobile near ' +
    'new non north object open patient peer performance problem product proof quality ' +
    'quick real results risk role sales second semi server service short single six small south start state step t team ' +
    'ten third three time top two user value vice water web well west wide world year zero'
  )
    .split(' ')
    .join('|')})-$`,
  'iu',
)
/** Halves that are more often a syllable ("in-" + "ternal"), so the second one has to match too. */
const COMPOUND_PAIR =
  /(?:^|[\s(/-])(?:in-(?:house|depth|person|store|app|memory|line|game)|co-(?:founder|founded|author|owner|worker|lead|op)|back-(?:end|office|up|to)|hand-(?:off|picked|written|held)|part-time|off-(?:site|shore|the|line|season)|on-(?:site|call|the|premises?|boarding|time|going)|out-of|over-the|up-(?:to|and)|work-(?:life|from)|re-(?:design|engineer|platform|architect)\p{L}*|pre-(?:sales|launch|production|seed)|post-(?:sales|launch|production|sale)|multi-(?:tenant|channel|region|cloud|year|site)|under-(?:\d+|the)|[ex]-\p{L}+)$/iu

export function appendText(text: string, more: string): string {
  // Re-join words hyphenated across lines ("devel-" + "opment"), but not "full-" + "time".
  if (/\p{L}-$/u.test(text) && /^\p{L}/u.test(more)) {
    const pair = text + (/^\p{L}+/u.exec(more)?.[0] ?? '')
    return COMPOUND.test(text) || COMPOUND_PAIR.test(pair) || !/^\p{Ll}/u.test(more) ? text + more : text.slice(0, -1) + more
  }
  return `${text} ${more}`
}

export function joinLines(texts: readonly string[]): string {
  return texts.reduce((joined, text) => (joined ? appendText(joined, text) : text), '')
}
