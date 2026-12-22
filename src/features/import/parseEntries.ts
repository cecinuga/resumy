import { createEntry, createItem, createListBlock } from '../resume/model/factories'
import type { Block, EntryBlock } from '../resume/model/types'
import { matchFieldLabel, type FieldName } from './fieldLabels'
import { appendText, breaksOff, continuesItem, isSetApart, openItem, wouldNotFit, type Flow, type OpenItem } from './flow'
import type { HeadingKind } from './headings'
import { degreeScore, namesOrganization, roleScore } from './lexicon'
import {
  DURATION,
  findDateRange,
  findTrailingDate,
  hasDate,
  isBullet,
  isDatePart,
  isEmploymentType,
  isLocation,
  isPlaceName,
  isUpperCase,
  peelPlace,
  SINGLE_DATE,
  stripBullet,
  wordCount,
} from './patterns'
import type { TextCell, TextLine } from './textLines'

/**
 * Jobs, degrees, projects: finds where each entry starts and which part of
 * its first lines is the title, the organization, the dates and the place.
 *
 * Every resume orders these differently, but one resume orders all entries of
 * a section the same way. So entries are read together: the look of the first
 * line tells where the next ones start, and the words of all entries vote on
 * which position holds the title ("Engineer", "Bachelor…") and which the
 * organization ("…S.p.A.", "University…").
 */

/** A piece of the lines above an entry's bullets. */
interface Part {
  text: string
  /** Where it was printed: parts of one cell belong closer together. */
  cell: string
  /** Right-aligned or next to the dates, where layouts put the place. */
  placeSlot: boolean
  link: string | undefined
}

interface Draft {
  header: TextLine[]
  /** Set once a header line holds a date. */
  dated: boolean
  items: string[]
}

interface Fields {
  date: string
  location: string
  parts: Part[]
  notes: string[]
}

export function parseEntries(kind: HeadingKind, input: readonly TextLine[], flow: Flow): Block[] {
  if (countFieldLabels(input) >= 2) return toBlocks(parseLabelledEntries(input, flow))

  const drafts = splitEntries(unwrapBulletedEntries(joinWrappedDates(input.filter((line) => !isTableHeader(line)))), flow)
  const fields = drafts.map((draft) => readFields(draft))
  const scoreOf = kind === 'education' || kind === 'certifications' ? degreeScore : roleScore
  settlePlaces(fields)
  if (kind !== 'projects') for (const field of fields) splitLonePart(field, scoreOf)

  const order = voteOnOrder(fields, scoreOf)
  const entries = drafts.map((draft, index) => {
    const { date, location, parts, notes } = fields[index]!
    const { title, subtitle, notes: more } = assignParts(parts, order, scoreOf)
    const links = kind === 'projects' || kind === 'publications' ? hiddenLinks(parts) : []
    return createEntry({ title, subtitle, date, location }, [...notes, ...more, ...draft.items, ...links])
  })
  if (kind === 'experience' || kind === 'volunteering') inheritEmployers(entries, drafts)
  return toBlocks(entries)
}

function toBlocks(entries: EntryBlock[]): Block[] {
  const filled = entries.filter((entry) => entry.title || entry.subtitle || entry.date || entry.location || entry.items.length)
  // Bullets without any job or school around them are simply a list.
  if (filled.every((entry) => !entry.title && !entry.subtitle && !entry.date)) {
    const items = filled.flatMap((entry) => entry.items.map((item) => item.text))
    return items.length ? [createListBlock(items)] : []
  }
  return filled.map((entry) => (!entry.title && entry.subtitle ? { ...entry, title: entry.subtitle, subtitle: '' } : entry))
}

/* ---------- Where entries start ---------- */

const contentCell = (line: TextLine): TextCell => line.cells.find((cell) => !cell.gutter) ?? line.cells[0]!

/** The date printed on a title line; dates in the middle of a sentence don't count. */
function lineDate(line: TextLine): string | null {
  for (const cell of line.cells) {
    const range = findDateRange(cell.text)
    if (range) {
      const rest = cell.text.replace(range, '').trim()
      const inSentence = !cell.text.startsWith(range) && (wordCount(rest) > 14 || (/[.!?]$/.test(rest) && wordCount(rest) > 5))
      if (!inSentence) return range
    }
    if (SINGLE_DATE.test(cell.text)) return cell.text
    const trailing = findTrailingDate(cell.text)
    if (trailing && wordCount(cell.text) <= 16) return trailing
  }
  return null
}

/** The look of a line. The first lines of all entries in a section share it. */
function lookOf(line: TextLine): string {
  const cell = contentCell(line)
  const run = cell.runs.find((part) => /[\p{L}\p{N}]/u.test(part.text)) ?? cell.runs[0]!
  return `${Math.round(line.fontSize)}|${run.bold}|${run.italic}|${isUpperCase(cell.text)}|${lineDate(line) !== null}`
}

/** "**Engineer**, Acme. Designed the …": the emphasis says that a title comes first. */
function opensWithTitle(line: TextLine): boolean {
  const [first, ...others] = contentCell(line).runs.filter((run) => /[\p{L}\p{N}]/u.test(run.text))
  return first !== undefined && others.length > 0 && others.every((run) => (first.bold && !run.bold) || (first.italic && !run.italic))
}

/** A sentence about the role rather than a title line. */
function isDescription(line: TextLine): boolean {
  if (line.bold || line.cells.length > 1 || lineDate(line) || opensWithTitle(line)) return false
  const words = wordCount(line.text)
  const isName = namesOrganization(line.text) || peelPlace(line.text.replace(/\.$/, '')) !== null
  if (words >= 4 && !isName && /(?:\p{L}{3}|\d|[%)])[.!?]$/u.test(line.text)) return true
  if (words >= 6 && /\p{Ll}{4}[.;] \p{Lu}/u.test(line.text)) return true
  // Titles can be long too, but they are made of names: "Charge Nurse, Emergency Department, Mercy Hospital, Boston, MA".
  const lowercase = line.text.split(/\s+/).filter((word) => /^\p{Ll}{2,}/u.test(word)).length
  return words >= 10 && lowercase * 2 >= words && peelPlace(line.text) === null
}

/** Running text under a finished title, recognized by its first line alone: "Responsible for the ramp-up of a gearbox with 200,000". */
function isPlainText(line: TextLine, header: readonly TextLine[], flow: Flow): boolean {
  if (line.cells.length > 1 || line.bold || opensWithTitle(line) || header.some((above) => lookOf(above) === lookOf(line))) return false
  const connectors = line.text.split(/\s+/).filter((word) => /^\p{Ll}{2,}/u.test(word)).length
  const reachesEdge = flow[line.column].right - line.right < line.fontSize * 6
  return wordCount(line.text) >= 6 && connectors >= 2 && reachesEdge && peelPlace(line.text) === null && !namesOrganization(line.text) && degreeScore(line.text) <= 0
}

/** "Thesis: ...", "GPA: 3.9", "Technologies: React, Node". */
function isLabelledDetail(line: TextLine): boolean {
  return line.cells.length === 1 && /^[\p{L} ]{2,30}:\s+\S/u.test(line.text) && matchFieldLabel(line.text.split(':')[0]!) !== 'location'
}

/** "Period | Role | Company" above a table of jobs. */
const isTableHeader = (line: TextLine) => line.cells.length >= 2 && !lineDate(line) && line.cells.every((cell) => matchFieldLabel(cell.text) !== null)

/** "Engineer, Acme (March 2019 –" + "June 2021)": puts the end of the dates back on their line. */
function joinWrappedDates(lines: readonly TextLine[]): TextLine[] {
  const joined: TextLine[] = []
  for (const line of lines) {
    const above = joined.at(-1)
    const [cell] = line.cells
    const rest = /^([^()]{1,30}\))\s*(.*)$/u.exec(cell?.text ?? '')
    const start = above && /\(([^()]*)$/u.exec(above.text)?.[1]
    if (above && cell && rest && start && above.column === line.column && findDateRange(`${start} ${rest[1]!}`)) {
      joined[joined.length - 1] = appendToCell(above, above.cells.at(-1)!, { ...cell, text: rest[1]!, runs: [{ ...cell.runs[0]!, text: rest[1]! }] })
      const others = [...(rest[2] ? [{ ...cell, text: rest[2], runs: [{ ...cell.runs.at(-1)!, text: rest[2] }] }] : []), ...line.cells.slice(1)]
      if (others.length > 0) joined.push(withCells(line, others))
    } else joined.push(line)
  }
  return joined
}

/** In some resumes every job is a bullet of its own: "• 2019–2021: Engineer, Acme". */
function unwrapBulletedEntries(lines: readonly TextLine[]): TextLine[] {
  const bullets = lines.filter((line) => isBullet(line.text))
  if (bullets.length === 0 || !bullets.every((line) => lineDate(line) && !/[.!?]$/.test(line.text))) return [...lines]
  return lines.map((line) => (isBullet(line.text) ? withoutBullet(line) : line))
}

function withoutBullet(line: TextLine): TextLine {
  const [first, ...others] = line.cells
  if (!first) return line
  const runs = first.runs.map((run) => ({ ...run }))
  while (runs[0] && (isBullet(runs[0].text.trim()) || /^\s*[•●○◦▪■–—*-]\s*$/.test(runs[0].text))) {
    const rest = stripBullet(runs[0].text.trim())
    if (rest && rest !== runs[0].text.trim()) {
      runs[0].text = rest
      break
    }
    runs.shift()
  }
  const cell = { ...first, runs, text: stripBullet(first.text) }
  return withCells(line, cell.text || others.length === 0 ? [cell, ...others] : others)
}

function splitEntries(lines: readonly TextLine[], flow: Flow): Draft[] {
  const drafts: Draft[] = []
  let current: Draft | null = null
  let open: OpenItem | null = null
  const anyDates = lines.some((line) => !isBullet(line.text) && lineDate(line))
  const first = lines.find((line) => !isBullet(line.text))
  const firstLook = first ? lookOf(first) : ''
  // Titles in the style of the text below them only stand out by what follows.
  const plainLook = lines.filter((line) => isBullet(line.text) || isDescription(line)).some((line) => lookOf(line) === firstLook)

  /** Whether dates come up within the next few title lines. */
  const datesAhead = (index: number): boolean => {
    for (const line of lines.slice(index, index + 4)) {
      if (isBullet(line.text) || isDescription(line)) return false
      if (lineDate(line)) return true
    }
    return false
  }

  const startsEntry = (line: TextLine, index: number, entry: Draft): boolean => {
    const date = lineDate(line)
    if (date && entry.dated) return true
    const looksFirst = lookOf(line) === firstLook
    if (entry.items.length > 0) return date !== null || (looksFirst && (!plainLook || !anyDates || datesAhead(index))) || (line.bold && datesAhead(index))
    if (entry.header.length === 0) return false
    const previous = entry.header.at(-1)!
    const apart = previous.page === line.page && line.y - previous.y > line.fontSize * 2.1
    // Dates that close the lines above end the entry when a line as bold as its title comes next.
    const isClosed = lineDate(previous) !== null && !previous.bold && entry.header.length >= 3
    if (isClosed && line.bold && lookOf(line) === lookOf(entry.header[0]!)) return true
    if (looksFirst || apart) return entry.dated ? !isLoneplace(line) : !anyDates && (entry.header.length >= 2 || !plainLook)
    return false
  }

  // Unbulleted descriptions of one sentence per line look like a paragraph that happens to break at each full stop.
  const isItemized = lines.some((line, index) => {
    const next = lines[index + 1]
    return next !== undefined && endsSentence(line, next) && !wouldNotFit(line, next, flow)
  })

  lines.forEach((full, index) => {
    let line = full
    if (isBullet(line.text)) {
      current ??= addDraft(drafts)
      const aside = line.cells.at(-1)!
      if (!current.dated && line.cells.length > 1 && (findDateRange(aside.text) || SINGLE_DATE.test(aside.text))) {
        // The dates of the entry, printed at the right end of its first bullet.
        current.header.push(withCells(line, [aside]))
        current.dated = true
        line = withCells(line, line.cells.slice(0, -1))
      }
      current.items.push(stripBullet(line.text))
      open = openItem(line)
      return
    }
    const nextSentence = isItemized && open !== null && !open.bullet && endsSentence(open.last, line)
    if (current && open && !nextSentence && continuesItem(line, open, flow)) {
      current.items.push(appendText(current.items.pop() ?? '', line.text))
      open.last = line
      return
    }
    const previous = current?.header.at(-1)
    const title = current && !open && previous ? joinTitle(previous, line, flow) : null
    if (current && title) {
      current.header[current.header.length - 1] = title
      current.dated ||= lineDate(title) !== null
      return
    }
    if (!current || startsEntry(line, index, current)) {
      current = addDraft(drafts)
      open = null
    } else if (open || isDescription(line) || (current.dated && isPlainText(line, current.header, flow)) || (current.dated && current.header.length >= 1 && isLabelledDetail(line))) {
      current.items.push(line.text)
      open = openItem(line)
      return
    }
    current.header.push(line)
    current.dated ||= lineDate(line) !== null
  })
  return drafts
}

function addDraft(drafts: Draft[]): Draft {
  const draft: Draft = { header: [], dated: false, items: [] }
  drafts.push(draft)
  return draft
}

const withCells = (line: TextLine, cells: TextCell[]): TextLine => {
  const segments = cells.map((cell) => cell.text)
  return { ...line, cells, segments, text: segments.join(' '), x: cells[0]!.x, right: cells.at(-1)!.right }
}

const endsSentence = (line: TextLine, next: TextLine) =>
  !isBullet(line.text) && !isBullet(next.text) && line.cells.length === 1 && next.cells.length === 1 &&
  wordCount(next.text) >= 3 && Math.abs(line.x - next.x) < 2 && line.fontSize === next.fontSize && /\p{Ll}[.;]$/u.test(line.text) && /^\p{Lu}/u.test(next.text)

const isLoneplace = (line: TextLine) => line.cells.length === 1 && isLocation(line.text)

/**
 * Joins a title line with the rest of it on the next line: "Bachelor of
 * Science in Computer" + "Science", also when the dates stand to its right.
 * Returns null when the next line is something else.
 */
function joinTitle(line: TextLine, next: TextLine, flow: Flow): TextLine | null {
  if (next.column !== line.column || next.page !== line.page || next.y - line.y > line.fontSize * 1.9 || (next.y - line.y > line.fontSize * 1.35 && isSetApart(next, line, flow))) return null
  // "Engineer, Acme, Milan." is finished: what follows describes it.
  if (/\p{L}{4}\.$/u.test(line.text) && /^\p{Lu}/u.test(next.text)) return null
  const content = line.cells.filter((cell) => !cell.gutter).flatMap(splitTouchingDate)
  if (content.length > line.cells.length) line = withCells(line, content)
  const [title, aside] = [content[0], content.at(-1)!]
  if (!title) return null
  if (line.cells.length > 2 && next.x > line.x + 2) return joinTableRow(line, next)
  if (content.length > 2) return null

  let joined: TextLine | null = null
  let rest = next.cells
  const nextAside = next.cells.at(-1)!
  const dates = `${aside.text} ${nextAside.text}`
  if (content.length === 2 && isDatePart(nextAside.text) && findDateRange(dates) === dates && Math.abs(nextAside.right - aside.right) < 60) {
    // The dates wrapped: "May 2018 –" + "Present".
    joined = appendToCell(line, aside, nextAside)
    rest = next.cells.slice(0, -1)
  }

  const [more] = rest
  if (more && rest.length === 1 && !more.gutter && Math.abs(more.x - title.x) < 2 && (lineDate(withCells(next, rest)) === null || endsWithDate(line, more) || isUnfinished(line, more)) && !isLabelledDetail(next)) {
    const [end, start] = [title.runs.findLast((run) => /[\p{L}\p{N}]/u.test(run.text)) ?? title.runs[0]!, more.runs[0]!]
    const sameStyle = end.bold === start.bold && end.italic === start.italic && Math.abs(title.fontSize - more.fontSize) < 0.6
    const charWidth = (more.right - more.x) / Math.max(more.text.length, 1)
    const needed = title.right + (more.text.split(' ')[0]!.length + 1) * charWidth
    const isFull = breaksOff(title.text) || (content.length === 2 ? needed + title.fontSize > aside.x : wouldNotFit(line, next, flow))
    if (sameStyle && (isFull || (/^\p{Ll}/u.test(more.text) && content.length === 1 && !lineDate(line)))) {
      const target = joined ?? line
      joined = appendToCell(target, target.cells.find((cell) => cell.x === title.x)!, more)
      rest = []
    }
  }
  if (joined && rest.length === 0) return { ...joined, y: next.y }

  // The last part wrapped, back to the margin: "2014 – 2016   Ohio State – Master of" + "Science in Nursing".
  const [whole] = next.cells
  const [end, start] = [aside.runs.at(-1)!, whole!.runs[0]!]
  const isBack = line.cells.length > 1 && next.cells.length === 1 && Math.abs(next.x - line.x) < 2 && lineDate(next) === null && !isLabelledDetail(next)
  const sameStyle = end.font === start.font && end.bold === start.bold && end.italic === start.italic && Math.abs(aside.fontSize - whole!.fontSize) < 0.6
  return isBack && sameStyle && lineDate(withCells(line, [aside])) === null && wouldNotFit(line, next, flow) ? { ...appendToCell(line, aside, whole!), y: next.y } : null
}

/** "University of Washington, Seattle," + "WA (2010 – 2014)": the dates come after the rest of the title. */
const isUnfinished = (line: TextLine, more: TextCell) => {
  const range = findDateRange(more.text)
  return lineDate(line) === null && range !== null && more.text.indexOf(range) > 1 && (/,$/.test(line.text) || /^\p{Ll}/u.test(more.text))
}

/** A row of a table whose cells wrap, except the one with the dates: each piece goes back to its column. */
function joinTableRow(line: TextLine, next: TextLine): TextLine | null {
  const columns = next.cells.map((more) => line.cells.find((cell) => Math.abs(cell.x - more.x) < 2))
  const fits = columns.every((column, index) => {
    const [end, start] = [column?.runs.at(-1), next.cells[index]!.runs[0]!]
    return end !== undefined && end.bold === start.bold && end.italic === start.italic && column!.fontSize === next.cells[index]!.fontSize
  })
  if (lineDate(next) !== null || !fits) return null
  let joined = line
  next.cells.forEach((more, index) => {
    joined = appendToCell(joined, joined.cells.find((cell) => cell.x === columns[index]!.x)!, more)
  })
  return { ...joined, y: next.y }
}

/** "Workplace Safety, State Board of" + "Education, 2018": the date closes the line that wrapped. */
const endsWithDate = (line: TextLine, more: TextCell) => lineDate(line) === null && findDateRange(more.text) === null && /\p{L}{3}[^\d]*(?:19|20)\d\d\)?$/u.test(more.text)

/** A title so long that it touches its dates: "…, Univer-  Sep 2010 – Jun 2014". */
function splitTouchingDate(cell: TextCell): TextCell[] {
  const date = cell.runs.at(-1)!
  const text = cell.runs.slice(0, -1).map((run) => run.text).join('').trimEnd()
  if (!breaksOff(text) || findDateRange(date.text.trim()) !== date.text.trim()) return [cell]
  const x = cell.right - ((cell.right - cell.x) * date.text.length) / cell.text.length
  return [{ ...cell, text, right: x, runs: cell.runs.slice(0, -1) }, { ...cell, text: date.text.trim(), x, runs: [date] }]
}

function appendToCell(line: TextLine, cell: TextCell, more: TextCell): TextLine {
  const runs = [...cell.runs.slice(0, -1), { ...cell.runs.at(-1)!, text: appendText(cell.runs.at(-1)!.text.trimEnd(), more.runs[0]!.text.trimStart()) }, ...more.runs.slice(1)]
  const joined: TextCell = { ...cell, runs, text: appendText(cell.text, more.text) }
  return withCells(line, line.cells.map((other) => (other === cell ? joined : other)))
}

/* ---------- What the first lines say ---------- */

const EDGES = /^[\s|,;:·•⋅∙\p{So}–—-]+|[\s|,;:·•⋅∙\p{So}–—-]+$/gu

function trimPart(text: string): string {
  return text
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(EDGES, '')
    .replace(/^\[\s*|\s*\]$/g, '')
    .replace(/\s+(?:at|presso|chez|bei)$/i, '')
    // A full stop after a name, but not the one of "S.p.A." or "Inc."
    .replace(/(\p{L}{5,}|,\s\p{Lu}{2})\.$/u, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** "Software Engineer | Acme", "Engineer at Acme", "Engineer — Acme". */
function splitAtSeparators(text: string): string[] {
  return text.split(/\s*[|•·⋅∙◦▪]\s+|\s+[|•·⋅∙◦▪]\s*|\s+[–—]\s+|\s+-\s+(?=[\p{Lu}\d])|\s+(?:at|@|presso|chez|bei)\s+(?=\p{Lu})/u)
}

/** Parts of a cell that differ in style: "**Engineer**, *Acme*, Milan". */
function splitAtStyles(cell: TextCell): { text: string; link: string | undefined }[] {
  const pieces: { text: string; link: string | undefined }[] = []
  let previous: TextCell['runs'][number] | null = null
  for (const run of cell.runs) {
    const last = pieces.at(-1)
    const restyled = previous !== null && (previous.bold !== run.bold || previous.italic !== run.italic)
    const refonted = previous !== null && previous.font !== run.font
    // "**City:** Milan" is a label with its value.
    if (last && /:\s*$/.test(last.text)) {
      last.text += run.text
      previous = run
      continue
    }
    const edge = last !== undefined && (/[\s,;:|–—(-]$/.test(last.text) || /^[\s,;:|–—)-]/.test(run.text))
    const punctuated = last !== undefined && (/[,;:|–—(-]\s*$/.test(last.text) || /^\s*[,;:|–—-]/.test(run.text))
    if (!last || (restyled && edge) || (refonted && punctuated)) pieces.push({ text: run.text, link: run.link })
    else {
      last.text += run.text
      last.link ??= run.link
    }
    if (/[\p{L}\p{N}]/u.test(run.text)) previous = run
  }
  return pieces
}

/** A description that starts on the title line: "Engineer, Acme, Milan. Designed the …". */
const RUN_IN = /^(.{4,120}?(?:\p{L}{4}|, \p{Lu}{2}|\)))\.\s+(\p{Lu}.*)$/su

const NOTE = /^(?:gpa|voto|grade|score|media|votazione)\b|^\d{2,3}\s*\/\s*\d{2,3}(?:\s*(?:cum laude|e lode|con lode))?$|^\d[.,]\d{1,2}\s*\/\s*\d/i

function readFields(draft: Draft): Fields {
  const fields: Fields = { date: '', location: '', parts: [], notes: [] }
  draft.header.forEach((line, lineIndex) => {
    line.cells.forEach((cell, cellIndex) => {
      const cellHasDate = lineDate({ ...line, cells: [cell] }) !== null
      const range = fields.date ? null : findDateRange(cell.text)
      if (range) fields.date = range.replace(/\s*[-–—]\s*$/, '')
      const pieces = splitAtStyles(cell).map((piece) => ({ ...piece, text: piece.text.replace(/\s+/g, ' ') }))
      // Dates that change style halfway are cut from the cell as a whole.
      const whole = range !== null && !pieces.some((piece) => piece.text.includes(range))
      for (const piece of whole ? [{ text: cell.text, link: pieces[0]?.link }] : pieces) {
        const text = range ? piece.text.replace(`(${range})`, range).replace(range, ' | ') : piece.text
        for (const raw of splitAtSeparators(text)) {
          let part = trimPart(raw)
          if (fields.date && part && DURATION.test(part)) part = trimPart(part.replace(DURATION, ''))
          if (!part) continue
          const runIn = RUN_IN.exec(part)
          if (runIn && wordCount(runIn[2]!) >= 4 && wordCount(runIn[1]!) <= 14) {
            fields.notes.push(/\.\s*$/.test(raw) && !/[.!?]$/.test(runIn[2]!) ? `${runIn[2]!}.` : runIn[2]!)
            part = trimPart(runIn[1]!)
          }
          const labelled = /^([^:]{2,60}?)\s*:\s*(.+)$/u.exec(part)
          const field = labelled && matchFieldLabel(labelled[1]!)
          if (field === 'location') {
            fields.location = fields.location ? `${fields.location}, ${labelled![2]!}` : labelled![2]!
            continue
          }
          if (field && field !== 'note' && field !== 'details') part = labelled![2]!.trim()
          if (!fields.date && SINGLE_DATE.test(part)) {
            fields.date = part
            continue
          }
          const trailing = fields.date ? null : findTrailingDate(part)
          if (trailing) {
            fields.date = trailing
            part = trimPart(part.slice(0, part.lastIndexOf(trailing)))
            if (!part) continue
          }
          if (NOTE.test(part) || field === 'note' || field === 'details') {
            fields.notes.push(part)
            continue
          }
          const last = cellIndex > 0 && cellIndex === line.cells.length - 1 && !line.cells[cellIndex - 1]!.gutter
          fields.parts.push({
            text: part,
            cell: `${lineIndex}.${cellIndex}`,
            placeSlot: cell.gutter || last || (cellHasDate && lineIndex + cellIndex > 0),
            link: piece.link,
          })
        }
      }
    })
  })
  return fields
}

/* ---------- Places ---------- */

/** Where an entry's place was found: a part of its own, or the end of a part. */
interface PlaceSpot {
  part: number
  tail: boolean
}

/** Finds the place of each entry. What some entries leave open, such as "Acme, Smallville", the others tell. */
function settlePlaces(all: Fields[]): void {
  const spots = all.map((fields) => settlePlace(fields))
  const found = spots.filter((spot) => spot !== null)
  all.forEach((fields, index) => {
    if (fields.location || spots[index]) return
    const { parts } = fields
    for (const { part: at, tail } of found) {
      const part = parts[at]
      if (!part) continue
      if (!tail && parts.length > 2 && isPlaceName(part.text)) {
        fields.location = parts.splice(at, 1)[0]!.text
        return
      }
      const comma = part.text.lastIndexOf(', ')
      if (tail && comma > 0 && isPlaceName(part.text.slice(comma + 2))) {
        fields.location = part.text.slice(comma + 2)
        part.text = part.text.slice(0, comma)
        return
      }
    }
  })
}

function settlePlace(fields: Fields): PlaceSpot | null {
  const { parts } = fields
  if (fields.location) return null
  if (parts.length > 1) {
    const known = parts.findIndex((part, index) => (index > 0 || part.placeSlot) && isLocation(part.text))
    // A capitalized word that isn't a known city is a place only where places go, and only if a name is left.
    const at = known !== -1 ? known : parts.length > 2 ? parts.findIndex((part) => part.placeSlot && isPlaceName(part.text)) : -1
    if (at !== -1) {
      fields.location = parts.splice(at, 1)[0]!.text
      return { part: at, tail: false }
    }
  }
  for (const [at, part] of parts.entries()) {
    const peeled = peelPlace(part.text)
    if (!peeled) continue
    part.text = peeled.rest
    fields.location = peeled.place
    return { part: at, tail: true }
  }
  return null
}

/* ---------- Title and organization ---------- */

type Score = (text: string) => number
interface Order {
  title: number
  subtitle: number
}

/** "Engineer, Acme Inc." on a line of its own: splits it at the comma that best tells the two apart. */
function splitLonePart({ parts }: Fields, scoreOf: Score): void {
  const [part] = parts
  if (!part || parts.length !== 1) return
  // "Ingeniera en Construcciones Levante": the same word also names the field of a degree, so the rest has to be an organization.
  const [, before, after] = /^(.+\S)\s+(?:en|in|à|bei der|bei dem|beim)\s+(\p{Lu}.*)$/su.exec(part.text) ?? []
  if (before && after && namesOrganization(after.split(',')[0]!) && !namesOrganization(before)) {
    parts.splice(0, 1, { ...part, text: before }, { ...part, text: after, cell: `${part.cell}b` })
    return
  }
  const tokens = part.text.split(/\s*,\s+/)
  if (tokens.length < 2 || wordCount(part.text) > 20) return
  let best = { at: 1, score: -Infinity }
  for (let at = 1; at < tokens.length; at += 1) {
    const [left, right] = [scoreOf(tokens.slice(0, at).join(' ')), scoreOf(tokens[at]!)]
    const score = Math.abs(left - right)
    if (score > best.score + 0.01) best = { at, score }
  }
  const [left, right] = [tokens.slice(0, best.at).join(', '), tokens.slice(best.at).join(', ')]
  parts.splice(0, 1, { ...part, text: left }, { ...part, text: right, cell: `${part.cell}b` })
}

const clamp = (value: number) => Math.max(-2, Math.min(2, value))

/** Lets all entries vote on which part is the title and which the organization. */
function voteOnOrder(all: readonly Fields[], scoreOf: Score): Order {
  const votes = [0, 0]
  for (const { parts } of all) {
    if (parts.length < 2) continue
    votes[0]! += clamp(scoreOf(parts[0]!.text))
    votes[1]! += clamp(scoreOf(parts[1]!.text))
  }
  // Without a clear winner the title comes first, as in most resumes.
  return votes[1]! > votes[0]! + 0.5 ? { title: 1, subtitle: 0 } : { title: 0, subtitle: 1 }
}

function assignParts(parts: readonly Part[], order: Order, scoreOf: Score): { title: string; subtitle: string; notes: string[] } {
  if (parts.length < 2) return { title: parts[0]?.text ?? '', subtitle: '', notes: [] }
  let { title, subtitle } = order
  const [asTitle, asSubtitle] = [scoreOf(parts[title]!.text), scoreOf(parts[subtitle]!.text)]
  // An entry that plainly says otherwise wins over the vote.
  if (asTitle <= -1.5 && asSubtitle >= 1.5) [title, subtitle] = [subtitle, title]

  // With more parts than fields, a better organization may follow: "Engineer – Platform – Acme Inc."
  if (parts.length > 2 && scoreOf === roleScore && !namesOrganization(parts[subtitle]!.text)) {
    const better = parts.findIndex((part, index) => index !== title && index !== subtitle && namesOrganization(part.text))
    if (better !== -1) subtitle = better
  }

  const fields = { title: [parts[title]!.text], subtitle: [parts[subtitle]!.text] }
  parts.forEach((part, index) => {
    if (index === title || index === subtitle) return
    // What is left belongs with whatever it was printed next to.
    const withTitle = part.cell === parts[title]!.cell && part.cell !== parts[subtitle]!.cell && !isEmploymentType(part.text)
    fields[withTitle ? 'title' : 'subtitle'].push(part.text)
  })
  return { title: fields.title.join(', '), subtitle: fields.subtitle.join(', '), notes: [] }
}

/** Several roles under one employer: the later ones only print their title. */
function inheritEmployers(entries: EntryBlock[], drafts: readonly Draft[]): void {
  entries.forEach((entry, index) => {
    const previous = entries[index - 1]
    const [own, above] = [drafts[index]!.header[0], drafts[index - 1]?.header]
    if (!previous?.subtitle || entry.subtitle || !entry.title || !entry.date || !own || !above) return
    const sameLookAsRole = above.length >= 2 && lookOf(own) !== lookOf(above[0]!) && above.slice(1).some((line) => lookOf(line) === lookOf(own))
    if (sameLookAsRole || (above.length === 1 && index >= 2 && lookOf(above[0]!) === lookOf(own) && entries[index - 1]!.subtitle === entries[index - 2]!.subtitle)) {
      entry.subtitle = previous.subtitle
    }
  })
}

/** Addresses that only exist as links on a project's name. */
function hiddenLinks(parts: readonly Part[]): string[] {
  const links = parts.flatMap(({ link, text }) => (link && /^https?:/i.test(link) && !text.includes('.') ? [link] : []))
  return [...new Set(links)].map((link) => link.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, ''))
}

/* ---------- Entries with labelled fields (Europass and the like) ---------- */

/** "Dates (from – to)" | "March 2020 – present", or "Employer: Acme". */
function readLabel(line: TextLine): { field: FieldName; label: string; value: string } | null {
  const [first, ...others] = line.cells
  const bare = stripBullet(first?.text ?? '')
  const field = matchFieldLabel(bare)
  if (field && others.length) return { field, label: bare, value: others.map((cell) => cell.text).join(' ') }
  const labelled = /^([^:]{2,80}?)\s*:\s*(.*)$/u.exec(stripBullet(line.text))
  const inline = labelled && matchFieldLabel(labelled[1]!)
  return inline ? { field: inline, label: labelled[1]!, value: labelled[2]! } : null
}

function countFieldLabels(lines: readonly TextLine[]): number {
  const fields = lines.flatMap((line) => readLabel(line)?.field ?? [])
  // Only a layout made of labels counts: "Thesis: …" under a degree doesn't make one.
  return new Set(fields.filter((field) => field === 'date' || field === 'title' || field === 'organization' || field === 'details')).size
}

function parseLabelledEntries(lines: readonly TextLine[], flow: Flow): EntryBlock[] {
  const entries: EntryBlock[] = []
  let entry: EntryBlock | null = null
  let field: FieldName | null = null
  let open: OpenItem | null = null
  let seen = new Set<FieldName>()
  const isItemized = lines.some((line, index) => {
    const next = lines[index + 1]
    return next !== undefined && endsSentence(line, next) && !wouldNotFit(line, next, flow)
  })
  const opening = lines.map(readLabel).find((label) => label)?.field ?? 'date'

  for (const line of lines) {
    const label = readLabel(line)
    if (label) {
      if (!entry || (label.field === opening && seen.has(opening))) {
        entry = createEntry({}, [])
        entries.push(entry)
        seen = new Set()
      }
      seen.add(label.field)
      field = label.field
      open = openItem(line)
      if (!label.value) continue
      if (field === 'date') entry.date ||= label.value
      else if (field === 'title') entry.title = entry.title ? `${entry.title}, ${label.value}` : label.value
      else if (field === 'organization') entry.subtitle = entry.subtitle ? `${entry.subtitle}, ${label.value}` : label.value
      else if (field === 'location') entry.location = entry.location ? `${entry.location}, ${label.value}` : label.value
      else entry.items.push(createItem(field === 'note' ? `${label.label}: ${label.value}` : stripBullet(label.value)))
      continue
    }
    if (!entry) {
      entry = createEntry({}, [])
      entries.push(entry)
    }
    const last = entry.items.at(-1)
    const nextSentence = isItemized && open !== null && /\p{Ll}[.;]$/u.test(open.last.text) && /^\p{Lu}/u.test(line.text)
    const wraps = open !== null && !nextSentence && continuesItem(line, { ...open, bullet: false, start: { ...open.start, x: line.x } }, flow)
    if (wraps && field === 'title') entry.title = appendText(entry.title, line.text)
    else if (wraps && field === 'organization') entry.subtitle = appendText(entry.subtitle, line.text)
    else if (wraps && last) last.text = appendText(last.text, line.text)
    else {
      entry.items.push(createItem(stripBullet(line.text)))
      field = 'details'
    }
    open = openItem(line)
  }

  for (const filled of entries) {
    if (filled.location) continue
    const peeled = peelPlace(filled.subtitle)
    if (peeled) [filled.subtitle, filled.location] = [peeled.rest, peeled.place]
  }
  return entries
}

/** Whether lines hold entries at all: something with a date. */
export function hasEntries(lines: readonly TextLine[]): boolean {
  return lines.some((line) => lineDate(line) !== null || hasDate(line.text)) || countFieldLabels(lines) >= 2
}
