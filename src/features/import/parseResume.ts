import {
  createDefaultDesign,
  createListBlock,
  createSection,
  createTagsBlock,
  createTextBlock,
} from '../resume/model/factories'
import { guessLanguage } from '../resume/model/language'
import type { Block, Design, Resume, Section } from '../resume/model/types'
import { appendText, continuesItem, isSetApart, joinLines, measureFlow, openItem, wouldNotFit, type Flow, type OpenItem } from './flow'
import { guessHeading, isUsualHeading, matchHeading, normalizeHeading, type HeadingKind } from './headings'
import { hasEntries, parseEntries } from './parseEntries'
import { parseHeader } from './parseHeader'
import { findDateRange, hasDate, isBullet, isContactDetail, isUpperCase, stripBullet, toSentenceCase, wordCount } from './patterns'
import { splitList } from '../../lib/text'
import { cleanText, type ColumnRole, type TextCell, type TextLine } from './textLines'

/**
 * Maps the lines of a resume PDF to a Resume. Resumes have no fixed
 * structure, so this works on cues ATS software also relies on: known
 * section headings and their typography, dates, bullets and contact
 * patterns. Anything it cannot place still ends up in the document, so
 * nothing the person wrote is lost.
 *
 * This module finds the sections and reads the simple ones; parseHeader.ts
 * reads the name and contact details, parseEntries.ts jobs and degrees.
 */
/** Far longer than any line of a resume; a guard against crafted files that would slow the patterns down. */
const MAX_LINE_LENGTH = 2000

function capLength(line: TextLine): TextLine {
  if (line.text.length <= MAX_LINE_LENGTH) return line
  const cap = (text: string) => text.slice(0, MAX_LINE_LENGTH)
  const cells = line.cells.slice(0, 20).map((cell) => ({ ...cell, text: cap(cell.text), runs: cell.runs.slice(0, 50).map((run) => ({ ...run, text: cap(run.text) })) }))
  return { ...line, text: cap(line.text), segments: cells.map((cell) => cell.text), cells }
}

/** Some designs print the contact details at the foot of the page: they belong with the header. */
function liftContactFooters(lines: readonly TextLine[]): TextLine[] {
  const footers = new Set<TextLine>()
  for (const page of new Set(lines.map((line) => line.page))) {
    const own = lines.filter((line) => line.page === page && line.column === 'main')
    for (let start = own.length - 1; start > own.length / 2 && start >= own.length - 5; start -= 1) {
      const [line, above] = [own[start]!, own[start - 1]!]
      if (line.y - above.y < line.fontSize * 2.5) continue
      const footer = own.slice(start)
      if (footer.some((other) => isContactDetail(other.text)) && footer.every((other) => wordCount(other.text) <= 14 && !hasDate(other.text))) {
        for (const other of footer) footers.add(other)
      }
      break
    }
  }
  // After the name, which opens the page.
  if (footers.size === 0) return [...lines]
  const [first, ...rest] = lines.filter((line) => !footers.has(line))
  return first ? [first, ...rest.slice(0, 1).filter((line) => line.page === first.page && !matchHeading(line.text)), ...footers, ...rest.slice(rest[0] && !matchHeading(rest[0].text) ? 1 : 0)] : [...footers]
}

/** A section name printed on the same line as its first entry, in larger type: "Education   Bachelor of Science…". */
function splitInlineHeadings(lines: readonly TextLine[]): TextLine[] {
  return lines.flatMap((line) => {
    const [first, ...others] = line.cells
    const largest = Math.max(...others.map((cell) => cell.fontSize))
    if (!first || others.length === 0 || !matchHeading(first.text) || first.fontSize < largest * 1.12) return [line]
    const part = (cells: TextLine['cells'], fontSize: number, bold: boolean): TextLine => {
      const segments = cells.map((cell) => cell.text)
      return { ...line, cells, segments, text: segments.join(' '), x: cells[0]!.x, right: cells.at(-1)!.right, fontSize, bold }
    }
    return [part([{ ...first, gutter: false }], Math.round(first.fontSize * 2) / 2, first.runs.every((run) => run.bold)), part(others, Math.round(largest * 2) / 2, others[0]!.runs[0]!.bold)]
  })
}

/** "PROFESSIONAL" over "EXPERIENCE": a section name on two lines, as narrow columns print them. */
function joinWrappedHeadings(lines: readonly TextLine[]): TextLine[] {
  const joined: TextLine[] = []
  for (const line of lines) {
    const above = joined.at(-1)
    const isWrapped =
      above && above.cells.length === 1 && line.cells.length === 1 && wordCount(line.text) <= 3 && above.page === line.page && above.column === line.column &&
      styleOf(above).key === styleOf(line).key && line.y - above.y <= line.fontSize * 1.6 && isUsualHeading(`${above.text} ${line.text}`)
    if (!isWrapped) {
      joined.push(line)
      continue
    }
    const text = `${above.text} ${line.text}`
    joined[joined.length - 1] = { ...above, text, segments: [text], cells: [{ ...above.cells[0]!, text }], right: Math.max(above.right, line.right) }
  }
  return joined
}

const COLUMNS: readonly ColumnRole[] = ['main', 'side']

export function parseResume(input: readonly TextLine[], design: Design = createDefaultDesign()): Resume {
  const lines = joinWrappedHeadings(splitInlineHeadings(liftContactFooters(input.filter((line) => line.text.trim()).map(capLength))))
  const flow = measureFlow(lines)
  const headings = COLUMNS.flatMap((column) => findHeadings(lines, column))

  if (headings.length === 0) return parseWithoutHeadings(lines, flow, design)

  // What comes before the first section of each column is the header, and so are blocks of contact details.
  const headerLines: TextLine[] = []
  const sections: (Section & { kind: HeadingKind })[] = []
  for (const column of COLUMNS) {
    const own = lines.map((line, index) => ({ line, index })).filter(({ line }) => line.column === column)
    const starts = headings.filter((heading) => lines[heading.index]!.column === column)
    const firstStart = starts[0]?.index ?? Infinity
    headerLines.push(...own.filter(({ index }) => index < firstStart).map(({ line }) => line))
    starts.forEach((heading, position) => {
      const end = starts[position + 1]?.index ?? Infinity
      const body = own.filter(({ index }) => index > heading.index && index < end).map(({ line }) => line)
      if (heading.kind === 'contact') {
        headerLines.push(...body)
        return
      }
      const { content, consent } = splitConsent(body)
      const blocks = parseBody(heading.kind, content, flow)
      const title = toSentenceCase(heading.text.replace(/[:\s]+$/, ''))
      if (blocks.length > 0) sections.push({ ...createSection(title, blocks), kind: heading.kind })
      if (consent.length > 0) sections.push({ ...createSection('Privacy', [createTextBlock(joinLines(consent.map((line) => line.text)))]), kind: 'custom' })
    })
  }

  const header = parseHeader(headerLines)
  if (header.summary) sections.unshift({ ...createSection('Summary', [createTextBlock(header.summary)]), kind: 'summary' })
  // A summary printed in a sidebar still introduces the resume.
  sections.sort((a, b) => Number(b.kind === 'summary') - Number(a.kind === 'summary'))
  if (header.details.length > 0) {
    const language = guessLanguage(lines.map((line) => line.text).join(' '))
    sections.push({ ...createSection(DETAILS_TITLES[language] ?? DETAILS_TITLES.en!, [createListBlock(header.details)]), kind: 'custom' })
  }
  return { version: 1, basics: header.basics, sections: sections.map(({ kind: _kind, ...section }) => section), design }
}

const DETAILS_TITLES: Record<string, string> = {
  en: 'Personal details',
  it: 'Dati personali',
  es: 'Datos personales',
  fr: 'Informations personnelles',
  de: 'Persönliche Daten',
}

function parseWithoutHeadings(lines: readonly TextLine[], flow: Flow, design: Design): Resume {
  const headerEnd = headerLength(lines)
  const header = parseHeader(lines.slice(0, headerEnd))
  const rest = lines.slice(headerEnd)
  const sections: Section[] = []
  if (header.summary) sections.push(createSection('Summary', [createTextBlock(header.summary)]))
  if (rest.length > 0) {
    const kind: HeadingKind = rest.some((line) => findDateRange(line.text)) ? 'experience' : 'summary'
    sections.push(createSection(kind === 'experience' ? 'Experience' : 'Details', parseBody(kind, rest, flow)))
  }
  if (header.details.length > 0) sections.push(createSection('Personal details', [createListBlock(header.details)]))
  return { version: 1, basics: header.basics, sections, design }
}

/** The privacy consent that closes most Italian resumes is not part of the last section. */
const CONSENT = /^(?:(?:io sottoscritt\p{L}*|il sottoscritto|la sottoscritta)\b.*)?(?:autorizzo|autorizza|si autorizza|dichiaro|acconsento)\b.*(?:dati|trattamento|privacy|d\.?\s?lgs|gdpr)/iu

function splitConsent(lines: readonly TextLine[]): { content: TextLine[]; consent: TextLine[] } {
  const start = lines.findIndex((line, index) => CONSENT.test(`${line.text} ${lines[index + 1]?.text ?? ''}`) && /autorizz|dichiar|acconsent|sottoscritt/i.test(line.text))
  if (start === -1) return { content: [...lines], consent: [] }
  return { content: lines.slice(0, start), consent: lines.slice(start) }
}

/* ---------- Headings ---------- */

interface Heading {
  index: number
  kind: HeadingKind
  text: string
}

function looksLikeHeading(line: TextLine): boolean {
  const words = wordCount(line.text)
  return (
    line.cells.length === 1 &&
    words >= 1 &&
    words <= 7 &&
    line.text.length <= 60 &&
    /\p{L}/u.test(line.text) &&
    !/[\d@]/.test(line.text) &&
    !/[.,;]$/.test(line.text) &&
    !isBullet(line.text)
  )
}

/** The most common font size, by characters. */
function commonSize(lines: readonly TextLine[]): number {
  const sizes = new Map<number, number>()
  for (const line of lines) sizes.set(line.fontSize, (sizes.get(line.fontSize) ?? 0) + line.text.length)
  return [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10
}

/** Visual style of a line: headings of one resume all share it. */
function styleOf(line: TextLine): { key: string; prominence: number } {
  const size = Math.round(line.fontSize)
  const upper = isUpperCase(line.text)
  return {
    key: `${size}|${line.bold}|${upper}`,
    prominence: size + (line.bold ? 1 : 0) + (upper ? 1 : 0),
  }
}

/** Finds the section headings of one column: a sidebar often has a heading style of its own. */
function findHeadings(lines: readonly TextLine[], column: ColumnRole): Heading[] {
  const own = lines.flatMap((line, index) => (line.column === column ? [{ line, index }] : []))
  const shaped = own.filter(({ line }) => looksLikeHeading(line))
  const bodySize = commonSize(own.map(({ line }) => line))
  const start = own[0]?.index ?? 0
  const known = shaped.flatMap(({ line, index }) => {
    const kind = matchHeading(line.text)
    return kind ? [{ line, index, kind }] : []
  })

  if (known.length === 0) {
    // No familiar heading: fall back to short, clearly emphasized lines. A sidebar may simply have none.
    if (column === 'side') return []
    return shaped
      .filter(({ line, index }) => index - start > 2 && (isUpperCase(line.text) || line.fontSize >= bodySize * 1.2))
      .map(({ line, index }) => ({ index, kind: 'custom' as const, text: line.text }))
  }

  // The style most dictionary hits share is the heading style. A hit drawn
  // less prominently (a "Tools" label inside Skills) is content, not a heading.
  const counts = new Map<string, number>()
  for (const { line } of known) counts.set(styleOf(line).key, (counts.get(styleOf(line).key) ?? 0) + 1)
  const headingStyle = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0]
  const reference = known.find(({ line }) => styleOf(line).key === headingStyle)!.line
  const minProminence = styleOf(reference).prominence - 0.5
  const firstKnown = known[0]!.index

  const headings: Heading[] = known
    .filter(({ line }) => styleOf(line).prominence >= minProminence)
    .map(({ line, index, kind }) => ({ index, kind, text: line.text }))

  // Unfamiliar headings drawn exactly like the familiar ones become custom
  // sections, provided that style stands out: bold alone is often also the
  // style of job titles.
  const inStyle = shaped.filter(({ line, index }) => index >= firstKnown && styleOf(line).key === headingStyle).length
  const mostlyKnown = reference.fontSize > bodySize && headings.length >= 3 && headings.length >= inStyle * 0.6
  const distinctive = isUpperCase(reference.text) || reference.fontSize >= bodySize * 1.15 || mostlyKnown
  if (distinctive) {
    for (const { line, index } of shaped) {
      const isKnown = headings.some((heading) => heading.index === index)
      if (!isKnown && index > firstKnown && styleOf(line).key === headingStyle) {
        headings.push({ index, kind: guessHeading(line.text) ?? 'custom', text: line.text })
      }
    }
  }
  return headings.sort((a, b) => a.index - b.index)
}

/** Without headings, the header runs until the first bullet, date or paragraph. */
function headerLength(lines: readonly TextLine[]): number {
  const end = lines.findIndex(
    (line, index) => index > 0 && (isBullet(line.text) || hasDate(line.text) || wordCount(line.text) > 14),
  )
  return Math.min(end === -1 ? lines.length : end, 6)
}

/* ---------- Section bodies ---------- */

function parseBody(kind: HeadingKind, lines: readonly TextLine[], flow: Flow): Block[] {
  switch (kind) {
    case 'summary':
      return parseProse(lines, flow)
    case 'experience':
    case 'education':
    case 'projects':
    case 'volunteering':
      return parseEntries(kind, lines, flow)
    case 'certifications':
    case 'awards':
    case 'publications':
      // Written as a bullet list, it stays one, dates included: "• AWS Certified Developer (2022)".
      return hasEntries(lines) && !isBulletList(lines) ? parseEntries(kind, lines, flow) : parseList(lines, flow)
    case 'skills':
    case 'interests':
      return parseTags(lines, flow, true)
    case 'languages':
      return parseTags(lines, flow, false)
    default: {
      if (lines.some((line) => findDateRange(line.text))) return parseEntries(kind, lines, flow)
      const listLike = lines.every((line) => isBullet(line.text) || wordCount(line.text) <= 8)
      return listLike ? parseList(lines, flow) : parseProse(lines, flow)
    }
  }
}

/** Whether every line is a bullet or, further in, the rest of one. */
const isBulletList = (lines: readonly TextLine[]): boolean => isBullet(lines[0]?.text ?? '') && lines.every((line) => isBullet(line.text) || line.x > lines[0]!.x + 1)

/** Paragraphs and bullet lists, in reading order. */
function parseProse(lines: readonly TextLine[], flow: Flow): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: string[] = []
  let open: OpenItem | null = null
  let previous: TextLine | null = null

  const flushParagraph = () => {
    if (paragraph.length) blocks.push(createTextBlock(joinLines(paragraph)))
    paragraph = []
  }
  const flushList = () => {
    if (list.length) blocks.push(createListBlock(list))
    list = []
    open = null
  }

  for (const line of lines) {
    if (isBullet(line.text)) {
      flushParagraph()
      list.push(stripBullet(line.text))
      open = openItem(line)
    } else if (open && continuesItem(line, open, flow)) {
      list[list.length - 1] = appendText(list.at(-1) ?? '', line.text)
      open.last = line
    } else {
      flushList()
      const gap = previous && previous.page === line.page ? line.y - previous.y : 0
      if (paragraph.length && gap > previous!.fontSize * 1.75) flushParagraph()
      paragraph.push(line.text)
    }
    previous = line
  }
  flushParagraph()
  flushList()
  return blocks
}

/** A plain list: one item per bullet or per line, with wrapped lines rejoined. */
function parseList(lines: readonly TextLine[], flow: Flow): Block[] {
  const items: string[] = []
  let open: OpenItem | null = null
  for (const line of lines) {
    if (open && continuesItem(line, open, flow)) {
      items[items.length - 1] = appendText(items.at(-1) ?? '', line.text)
      open.last = line
    } else {
      items.push(stripBullet(line.text))
      open = openItem(line)
    }
  }
  return items.length ? [createListBlock(items)] : []
}

/* ---------- Skills, languages, interests ---------- */

/** Words that say how well someone speaks a language or knows a tool. */
const LEVEL_WORDS = new Set(
  (
    'a1 a2 b1 b2 c1 c2 native speaker mother tongue madrelingua first language fluent fluente fluently bilingual bilingue proficient proficiency advanced ' +
    'avanzato avanzata upper lower pre intermediate intermedio intermedia basic basics base elementary elementare beginner principiante expert esperto good very buono buona ' +
    'ottimo ottima discreto discreta sufficiente scolastico scolastica conversational conversation professional working limited full or and level livello excellent ' +
    'muttersprache fliessend verhandlungssicher grundkenntnisse gute sehr kenntnisse courant natif native langue maternelle debutant nativo nativa avanzado basico medio ' +
    'alto bajo fluido lingua materna reading writing speaking knowledge'
  ).split(' '),
)
const isLevel = (text: string): boolean => {
  const words = normalizeHeading(text).split(' ')
  return words.length <= 6 && words.every((word) => LEVEL_WORDS.has(word))
}

/** The text of a cell, with a comma wherever tags are set apart by space alone. */
function listText(cell: TextCell, isList: boolean): string {
  if (!isList || /[,;|•·]/.test(cell.text) || !cell.runs.some((run) => run.apart)) return cell.text
  return cleanText(cell.runs.map((run) => (run.apart ? `, ${run.text}` : run.text)).join('')).replace(/^, |([,:;(]) ?,/g, '$1')
}

interface TagLine {
  label: string
  /** The rest of the line, with its gaps turned into commas. */
  text: string
  line: TextLine
}

/** Finds a label in front of the values: in a cell of its own, in bold, or before a colon. */
function readTagLine(line: TextLine, allowLabels: boolean): TagLine {
  const [first, ...others] = line.cells
  const text = stripBullet(line.cells.map((cell) => listText(cell, allowLabels)).join(', '))
  if (!first || !allowLabels) return { label: '', text, line }
  const isLabel = (value: string) => wordCount(value) <= 6 && !/[,;|•·]/.test(value) && /\p{L}/u.test(value)

  const labelled = /^([^:]{2,40}?)\s*:\s*(.+)$/u.exec(text)
  if (labelled && isLabel(labelled[1]!)) return { label: labelled[1]!, text: labelled[2]!.replace(/^,\s*/, ''), line }
  if (others.length > 0) {
    const label = stripBullet(first.text)
    const values = others.map((cell) => listText(cell, allowLabels)).join(', ')
    const setApart = first.gutter || (first.runs[0]!.bold && !others[0]!.runs[0]!.bold)
    if (setApart && isLabel(label) && !isLevel(values)) return { label, text: values, line }
    return { label: '', text, line }
  }
  // "**Languages** Go, Python"
  const [run, ...rest] = first.runs.filter((part) => part.text.trim())
  const values = rest.map((part) => part.text).join('').trim()
  if (run && values && run.bold && !rest[0]!.bold && isLabel(stripBullet(run.text)) && /[,;|•·]/.test(values)) {
    return { label: stripBullet(run.text).replace(/[\s:–—-]+$/, ''), text: values.replace(/^[\s:–—-]+/, ''), line }
  }
  return { label: '', text, line }
}

/** "English (Native)", or a row of tags drawn side by side: the next line starts something new. */
const isComplete = ({ text, line }: TagLine): boolean =>
  !/[,;(]$/.test(text) && ((/\)$/.test(text) && !text.includes(',')) || line.cells.some((cell) => cell.runs.some((run) => run.apart)))

/** "English" next to "Native" is one language, not two. */
function joinLevels(line: TextLine): TextLine {
  const texts = line.cells.map((cell) => cell.text)
  if (texts.length !== 2 || /[,;|]/.test(texts.join('')) || !isLevel(texts[1]!)) return line
  const text = `${texts[0]} (${texts[1]})`
  return { ...line, text, segments: [text], cells: [{ ...line.cells[0]!, text, right: line.right, gutter: false }] }
}

const splitTags = (text: string): string[] => splitList(text.replace(/\s+[/■●○♦]\s+/g, ', ').replace(/^[■●○♦]\s*/, ''))

/** Skills-like content: "Label: a, b, c" lines become labelled tag groups. */
function parseTags(input: readonly TextLine[], flow: Flow, allowLabels: boolean): Block[] {
  const lines = joinStackedLevels(input).map(allowLabels ? joinLevels : joinLanguage)
  // Rejoin lists that wrap: "Python, Go," + "Rust", or "…, Google" + "Analytics".
  const entries: TagLine[] = []
  for (const line of lines) {
    const next = readTagLine(line, allowLabels)
    const previous = entries.at(-1)
    const wraps =
      previous && !next.label && !isBullet(line.text) && line.column === previous.line.column && !(isComplete(previous) && !/^\p{Ll}/u.test(next.text)) &&
      (/[,;(]$/.test(previous.text) || /^\p{Ll}/u.test(next.text) || previous.text.lastIndexOf('(') > previous.text.lastIndexOf(')') ||
        (line.cells.length === 1 && !(line.bold && !previous.line.bold) && !isSetApart(line, previous.line, flow) && wouldNotFit(previous.line, line, flow) &&
          // Without running text nothing shows where the column ends; a list of commas does.
          (flow[line.column].hasProse || /[,;]/.test(previous.text))))
    if (wraps) {
      previous.text = appendText(previous.text, next.text)
      previous.line = line
    } else entries.push(next)
  }

  const blocks: Block[] = []
  let loose: string[] = []
  let pendingLabel = ''
  const flushLoose = () => {
    if (loose.length) blocks.push(createTagsBlock(pendingLabel, loose))
    loose = []
    pendingLabel = ''
  }
  // Labels on lines of their own differ from the values under them: bold over plain, or the other way round.
  const hasBoth = lines.some((line) => line.bold) && lines.some((line) => !line.bold)
  const boldLabels = !lines[0] || lines[0].bold || /[,;]/.test(lines[0].text) || wordCount(lines[0].text) > 4

  entries.forEach(({ label, text, line }, index) => {
    const next = entries[index + 1]
    const isStandaloneLabel =
      allowLabels && !label && hasBoth && line.bold === boldLabels && !isBullet(line.text) && wordCount(text) <= 5 && !/[,;]/.test(text) && next !== undefined && next.line.bold !== line.bold
    if (label) {
      flushLoose()
      blocks.push(createTagsBlock(label, splitTags(text)))
    } else if (isStandaloneLabel) {
      flushLoose()
      pendingLabel = text.replace(/:$/, '')
    } else {
      loose = loose.concat(splitTags(text))
    }
  })
  flushLoose()

  // Whole sentences are not tags: keep them as a list instead.
  const items = blocks.flatMap((block) => (block.type === 'tags' ? block.items : []))
  const averageWords = items.reduce((sum, item) => sum + wordCount(item.text), 0) / Math.max(items.length, 1)
  if (averageWords > 5) return [createListBlock(entries.map(({ label, text }) => (label ? `${label}: ${text}` : text)))]
  return blocks
}

/** Levels printed under the names they belong to, for one language or a row of them. */
function joinStackedLevels(lines: readonly TextLine[]): TextLine[] {
  const joined: TextLine[] = []
  for (const line of lines) {
    const above = joined.at(-1)
    const fits = above && above.page === line.page && line.y - above.y <= line.fontSize * 2 && above.cells.length === line.cells.length &&
      line.cells.every((cell, index) => isLevel(cell.text) && Math.abs(cell.x - above.cells[index]!.x) <= 3 && !isLevel(above.cells[index]!.text) && !/[()\d,:]/.test(above.cells[index]!.text))
    if (!fits) {
      joined.push(line)
      continue
    }
    const cells = above.cells.map((cell, index) => ({ ...cell, text: `${cell.text} (${line.cells[index]!.text})` }))
    const segments = cells.map((cell) => cell.text)
    joined[joined.length - 1] = { ...above, cells, segments, text: segments.join(' '), y: line.y, bold: false }
  }
  return joined
}

/** A language with its level beside it, however the level is worded. */
function joinLanguage(line: TextLine): TextLine {
  const [name, level] = line.cells
  if (line.cells.length !== 2 || !name || !level || /[,;|:]/.test(name.text)) return line
  if (!name.gutter && !isLevel(level.text)) return line
  const text = `${name.text} (${level.text})`
  return { ...line, text, segments: [text], cells: [{ ...name, text, right: line.right, gutter: false }] }
}
