import { subsetsOf, type Subset } from '../export/fontCoverage'
import { resolveDesign, type ResolvedDesign } from '../resume/design/resolve'
import { guessLanguage } from '../resume/model/language'
import { linkify } from '../resume/model/links'
import { contactEntries, printableResume, printedText } from '../resume/model/printable'
import type { Block, EntryBlock, Resume, TextItem } from '../resume/model/types'
import { bp, breakLongWords, escapeTex, pdfString, pdfUri, rgb } from './escape'
import { declareFonts, fontFiles, scriptRuns, type FontFile } from './fonts'

/**
 * The resume as a LaTeX document, which XeLaTeX turns into the PDF. Single
 * column, real text, standard headings and reading order identical to the
 * visual order: what applicant tracking systems parse best. It mirrors the
 * editable sheet through the shared design (same sizes, colors and spacing)
 * and places lines as CSS does: every line is a box as tall as its line
 * height, split at the baseline by the font's ascent and descent, and blocks
 * are spaced from box to box. So lines and page breaks fall where the sheet
 * shows them.
 */

export interface LatexDocument {
  /** main.tex */
  source: string
  /** The font files it reads, saved next to it (see texFontPath). */
  fonts: FontFile[]
  /** The images it reads, by file name: the photo, if any. */
  images: Record<string, Uint8Array>
}

/** Macros the document is written with. Lengths are in PDF points (bp). */
const PREAMBLE = String.raw`\pagestyle{empty}
\raggedbottom
\setlength\parindent{0pt}
\setlength\parskip{0pt}
\setlength\topskip{0pt}
\setlength\maxdepth{0pt}
% Every line is as tall as its line height (see \resumystyle), however tall its letters.
\lineskiplimit=-\maxdimen \normallineskiplimit=-\maxdimen
% Words are never hyphenated, so they read back whole. A paragraph leaves at least two lines on either page.
\hyphenpenalty=10000 \exhyphenpenalty=10000 \clubpenalty=10000 \widowpenalty=10000
\newdimen\resumyw
\newbox\resumybox
% \resumystyle{size}{line height}{height above the baseline}: the text size, and the strut that gives a line its height.
\newcommand\resumystyle[3]{\fontsize{#1}{#2}\selectfont\def\resumystrut{\vrule width0pt height#3 depth\dimexpr#2-#3\relax}}
% A paragraph: {style, font and color}{text}.
\newcommand\resumypar[2]{{\noindent#1\resumystrut#2\resumystrut\par}}
% The space between two blocks, from the bottom of one line to the top of the next; \resumykeep keeps them on one page.
\newcommand\resumygap[1]{\par\vskip#1\relax\nointerlineskip}
\newcommand\resumykeep[1]{\par\nobreak\vskip#1\relax\nointerlineskip}
% A new page, unless this much fits on the current one.
\newcommand\resumyneed[1]{\par\begingroup\dimen0=\pagegoal\advance\dimen0-\pagetotal\ifdim\dimexpr#1\relax>\dimen0\ifdim\dimen0>0pt\vfil\penalty-10000\fi\fi\endgroup}
% A link to #1 (a PDF string). The annotation follows the text across line breaks.
\newcommand\resumylink[2]{\special{pdf:bann<</Type/Annot/Subtype/Link/Border[0 0 0]/A<</S/URI/URI#1>>>>}#2\special{pdf:eann}}
% Text in the font file of another script.
\newcommand\resumyscript[2]{{\fontfamily{resumy-#1}\selectfont#2}}
% Between two contacts: the dot ends a line, never starts one.
\newcommand\resumysep{\nobreak\hspace{.75em}{\color{rule}·}\hspace{.75em}}
% A row: a paragraph on the left and, on the right, {style}{text} at its own width, up to 45% of the line.
% #4 raises the right part so that the tops of both line up.
\newcommand\resumyrow[4]{\setbox0\hbox{#2#3}\resumyw=\wd0 \ifdim\resumyw>.45\linewidth\resumyw=.45\linewidth\fi
  \noindent\parbox[t]{\dimexpr\linewidth-\resumyw-12bp\relax}{\raggedright#1}\hfill\raisebox{#4}{\parbox[t]{\resumyw}{\raggedleft\resumypar{#2}{#3}}}\par}
% A bullet point, kept whole on one page, its lines aligned after the dot.
\newcommand\resumybullet[2]{{\interlinepenalty=10000 \noindent\hangindent=10bp\hangafter=1 #1\resumystrut\makebox[10bp][l]{\color{accent}•}#2\resumystrut\par}}
% A rule across the line: {color}{thickness}.
\newcommand\resumyrule[2]{\hbox{\color{#1}\vrule width\linewidth height#2 depth0pt}}
% The photo: {file}{size}{clipping path, in PDF operators}.
\newcommand\resumyphoto[3]{\hbox{\special{pdf:literal direct q}\special{pdf:literal #3 W n}\XeTeXpicfile "#1" width #2 height #2\special{pdf:literal direct Q}}}`

/** A sequence of blocks, each spaced from the previous one by their margins, which add up as on the sheet. */
class Blocks {
  private readonly parts: string[] = []
  /** The margin below the last block; null before the first. */
  private margin: number | null = null
  private keepNext = false
  /** Every block stays on the same page as the previous one: the header. */
  private readonly keepAll: boolean

  constructor(keepAll = false) {
    this.keepAll = keepAll
  }

  /** `keepNext`: the next block stays on the same page as this one (after a heading, within an entry's title lines). */
  add(latex: string, { top = 0, bottom = 0, keepNext = false }: { top?: number; bottom?: number; keepNext?: boolean } = {}): void {
    const gap = (this.margin ?? 0) + top
    if (this.margin !== null || gap > 0) this.parts.push(`\\resumy${this.keepAll || this.keepNext ? 'keep' : 'gap'}{${bp(gap)}}`)
    this.parts.push(latex)
    this.margin = bottom
    this.keepNext = keepNext
  }

  /** Adds to the margin below the last block: an entry's own margin, below its last bullet. */
  extend(margin: number): void {
    this.margin = (this.margin ?? 0) + margin
  }

  get empty(): boolean {
    return this.parts.length === 0
  }

  toString(): string {
    return this.parts.join('\n')
  }
}

/** Turns resume text into LaTeX for one document, noting the scripts it uses. */
class Writer {
  readonly subsets = new Set<Subset>(['latin'])
  readonly design: ResolvedDesign

  constructor(design: ResolvedDesign) {
    this.design = design
  }

  /** Plain text, escaped, in the font files of its scripts. */
  text(raw: string): string {
    return scriptRuns(this.design.font, breakLongWords(raw.normalize('NFC')))
      .map(({ subset, text }) => {
        this.subsets.add(subset)
        const latex = escapeTex(text)
        return subset === 'latin' ? latex : `\\resumyscript{${subset}}{${latex}}`
      })
      .join('')
  }

  /** Text with its web addresses and emails clickable. Links keep the color of the text around them. */
  linked(raw: string): string {
    return linkify(raw)
      .map((part) => (part.href ? this.link(part.href, this.text(part.text)) : this.text(part.text)))
      .join('')
  }

  link(href: string, latex: string): string {
    return `\\resumylink{${pdfUri(href)}}{${latex}}`
  }

  /** \resumystyle for text of this size: its line, and where the baseline sits in it (CSS half-leading). */
  style(size: number, lineHeight = this.design.lineHeight): string {
    return `\\resumystyle{${bp(size)}}{${bp(size * lineHeight)}}{${bp(this.above(size, lineHeight))}}`
  }

  /** How far below the top of its line the baseline sits. */
  above(size: number, lineHeight = this.design.lineHeight): number {
    const { ascent, descent } = this.design.font
    return ((lineHeight - ascent - descent) * size) / 2 + ascent * size
  }
}

export function resumeToLatex(resume: Resume): LatexDocument {
  const printable = printableResume(resume)
  const design = resolveDesign(resume.design)
  const writer = new Writer(design)
  const images: Record<string, Uint8Array> = {}

  const body = new Blocks()
  body.add(header(printable, writer, images), { bottom: design.spacing.section })
  printable.sections.forEach((section, index) => {
    body.add(heading(section.title, section.blocks[0], writer), {
      top: index > 0 ? design.spacing.section : 0,
      bottom: design.spacing.block * 0.8,
      keepNext: true,
    })
    for (const block of section.blocks) addBlock(body, block, writer)
  })

  const subsets = subsetsOf(design.font).filter((subset) => writer.subsets.has(subset))
  const source = [
    '% Made by Resumy from your resume. Compile it with XeLaTeX.',
    '\\documentclass{article}',
    `\\usepackage[paperwidth=${bp(design.paper.width)},paperheight=${bp(design.paper.height)},margin=${bp(design.margin)}]{geometry}`,
    '\\usepackage{color}',
    `% ${design.font.family}, from the files the sheet uses: one family per script.`,
    declareFonts(design.font, subsets),
    '\\renewcommand\\familydefault{resumy}',
    '\\renewcommand\\bfdefault{b}',
    ...Object.entries(design.colors).map(([name, hex]) => `\\definecolor{${name}}{rgb}{${rgb(hex)}}`),
    PREAMBLE,
    '\\begin{document}',
    metadata(printable),
    `\\raggedright\\color{text}${writer.style(design.sizes.body)}`,
    body.toString(),
    '\\end{document}',
    '',
  ].join('\n')

  return { source, fonts: fontFiles(design.font, subsets), images }
}

/** The document's title, author and language, as the PDF's own information. */
function metadata(resume: Resume): string {
  const { basics } = resume
  const skills = resume.sections.flatMap((section) =>
    section.blocks.flatMap((block) => (block.type === 'tags' ? block.items.map((item) => item.text) : [])),
  )
  const info: [string, string][] = [
    ['Title', basics.name ? `${basics.name} – Resume` : 'Resume'],
    ['Author', basics.name],
    ['Subject', basics.headline || 'Resume'],
    ['Keywords', skills.slice(0, 40).join(', ')],
    ['Creator', 'Resumy'],
    ['Producer', 'Resumy'],
  ]
  const entries = info.filter(([, value]) => value).map(([key, value]) => `/${key}${pdfString(value)}`)
  const language = pdfString(guessLanguage(printedText(resume)))
  return [
    `\\special{pdf:docinfo<<${entries.join('')}>>}`,
    // The language, for screen readers; and viewers show the title rather than the file name.
    `\\special{pdf:put @catalog<</Lang${language}/ViewerPreferences<</DisplayDocTitle true>>>>}`,
  ].join('\n')
}

function header(resume: Resume, writer: Writer, images: Record<string, Uint8Array>): string {
  const { design } = writer
  const { basics } = resume
  const { sizes } = design
  const centered = design.template.header.align === 'center'

  const identity = new Blocks(true)
  if (basics.name) {
    identity.add(`\\resumypar{${writer.style(sizes.name, 1.15)}\\bfseries\\color{name}}{${writer.text(basics.name)}}`)
  }
  if (basics.headline) {
    identity.add(`\\resumypar{${writer.style(sizes.headline)}\\color{headline}}{${writer.text(basics.headline)}}`, { top: 3 })
  }
  const contacts = contactEntries(basics).map((contact) => {
    // A short contact stays on one line, as on the sheet.
    const text = writer.text(contact.text.length <= 30 ? contact.text.replaceAll(' ', ' ') : contact.text)
    return contact.href ? writer.link(contact.href, text) : text
  })
  if (contacts.length > 0) {
    identity.add(`\\resumypar{${writer.style(sizes.small)}\\color{muted}}{${contacts.join('\\resumysep ')}}`, { top: 6 })
  }

  const photo = basics.photo ? photoFile(basics.photo) : null
  const photoSize = sizes.name * 2.6
  if (photo) images[photo.name] = photo.bytes
  const picture = photo && `\\resumyphoto{${photo.name}}{${bp(photoSize)}}{${clipPath(photoSize, design.template.photoShape === 'circle' ? photoSize / 2 : 6)}}`

  const parts = new Blocks(true)
  if (centered) {
    if (picture) parts.add(`\\hbox to\\linewidth{\\hfil${picture}\\hfil}`)
    if (!identity.empty) parts.add(`{\\centering\n${identity}\n\\par}`, { top: picture ? 8 : 0 })
  } else if (picture) {
    const minipage = (width: string, content: string) => `\\begin{minipage}[t]{${width}}\\vspace{0pt}\\raggedright\n${content}\n\\end{minipage}`
    const beside = identity.empty ? '' : `\\hspace{14bp}${minipage(`\\dimexpr\\linewidth-${bp(photoSize + 14)}\\relax`, String(identity))}`
    parts.add(`\\noindent${minipage(bp(photoSize), picture)}${beside}\\par`)
  } else if (!identity.empty) {
    parts.add(String(identity))
  }
  if (design.template.header.divider) parts.add('\\resumyrule{rule}{0.75bp}', { top: centered ? 8 + 4 : 14 })
  // An empty header still takes its margin, as on the sheet.
  return parts.empty ? '\\hbox{}' : String(parts)
}

/** A photo data URL as a file XeTeX reads, or null for a format it doesn't. */
function photoFile(dataUrl: string): { name: string; bytes: Uint8Array } | null {
  const match = /^data:image\/(jpeg|png);base64,(.+)$/.exec(dataUrl)
  if (!match) return null
  return { name: `photo.${match[1] === 'png' ? 'png' : 'jpg'}`, bytes: Uint8Array.from(atob(match[2]!), (char) => char.charCodeAt(0)) }
}

/** A square of this size with rounded corners (a circle when the radius is half the size), as a PDF path from its bottom left corner. */
function clipPath(size: number, radius: number): string {
  // Control points of a quarter circle drawn as a cubic Bézier curve.
  const k = radius * 0.5523
  const [r, s] = [radius, size]
  const n = (value: number) => String(Math.round(value * 1000) / 1000)
  const path: (string | number)[] = [
    r, 0, 'm', s - r, 0, 'l', s - r + k, 0, s, r - k, s, r, 'c',
    s, s - r, 'l', s, s - r + k, s - r + k, s, s - r, s, 'c',
    r, s, 'l', r - k, s, 0, s - r + k, 0, s - r, 'c',
    0, r, 'l', 0, r - k, r - k, 0, r, 0, 'c', 'h',
  ]
  return path.map((part) => (typeof part === 'number' ? n(part) : part)).join(' ')
}

/**
 * How much of a section's first block must follow its heading on the same
 * page, in points: an entry's title lines (kept together anyway), or the
 * first two lines of anything else. Never less than four lines.
 */
function startOfSection(block: Block | undefined, design: ResolvedDesign): number {
  const line = design.sizes.body * design.lineHeight
  let lines = 2
  if (block?.type === 'entry') {
    const datesRight = design.template.entry.datePlacement === 'right'
    lines = datesRight
      ? Number(Boolean(block.title || block.date)) + Number(Boolean(block.subtitle || block.location))
      : Number(Boolean(block.title)) + Number(Boolean(block.subtitle)) + Number(Boolean(block.date || block.location))
  }
  return Math.max(design.sizes.body * 4, lines * line + design.spacing.block)
}

/** A section heading. It moves to the next page along with the start of its section, never alone at the bottom. */
function heading(title: string, first: Block | undefined, writer: Writer): string {
  const { design } = writer
  const { decoration, uppercase } = design.template.heading
  const text = `\\resumypar{${writer.style(design.sizes.heading, 1.2)}\\bfseries\\color{heading}}{${writer.text(uppercase ? title.toUpperCase() : title)}}`
  const box = {
    rule: `${text}\\nointerlineskip\\vskip2bp\\resumyrule{rule}{0.75bp}`,
    bar: `\\hbox{{\\color{accent}\\vrule width3bp}\\hskip6bp\\parbox[t]{\\dimexpr\\linewidth-9bp\\relax}{\\raggedright${text}}}`,
    underline: `${text}\\nointerlineskip\\vskip3bp\\hbox{\\color{accent}\\vrule width28bp height1.5bp depth0pt}`,
    none: text,
  }[decoration]
  return [
    `\\setbox\\resumybox\\vbox{${box}}`,
    `\\resumyneed{\\ht\\resumybox+\\dp\\resumybox+${bp(startOfSection(first, design))}}`,
    '\\box\\resumybox',
  ].join('\n')
}

function addBlock(blocks: Blocks, block: Block, writer: Writer): void {
  const { spacing } = writer.design
  const body = writer.style(writer.design.sizes.body)
  switch (block.type) {
    case 'entry':
      addEntry(blocks, block, writer)
      blocks.extend(spacing.block)
      return
    case 'text':
      blocks.add(`\\resumypar{${body}}{${writer.linked(block.text)}}`, { bottom: spacing.block })
      return
    case 'list':
      addBullets(blocks, block.items, writer)
      return
    case 'tags': {
      const label = block.label ? `{\\bfseries ${writer.text(block.label)}: }` : ''
      blocks.add(`\\resumypar{${body}}{${label}${writer.linked(block.items.map((item) => item.text).join(', '))}}`, {
        bottom: spacing.item * 2,
      })
      return
    }
  }
}

/** An entry's title lines, kept together on one page, then its bullets. */
function addEntry(blocks: Blocks, entry: EntryBlock, writer: Writer): void {
  const { design } = writer
  const { sizes, template } = design
  const datesRight = template.entry.datePlacement === 'right'
  const body = writer.style(sizes.body)
  const small = `${writer.style(sizes.small)}\\color{muted}`
  const subtitle = `${body}${template.entry.subtitleStyle === 'italic' ? '\\itshape' : ''}\\color{subtitle}`
  // The right part is smaller: raised, so the tops of both line up as on the sheet.
  const raise = bp(writer.above(sizes.body) - writer.above(sizes.small))
  const row = (left: string, right: string) =>
    right ? `\\resumyrow{${left}}{${small}}{${right}}{${raise}}` : left

  const rows: string[] = []
  if (entry.title || (datesRight && entry.date)) {
    rows.push(row(`\\resumypar{${body}\\bfseries}{${writer.linked(entry.title)}}`, datesRight ? writer.text(entry.date) : ''))
  }
  if (entry.subtitle || (datesRight && entry.location)) {
    rows.push(row(`\\resumypar{${subtitle}}{${writer.linked(entry.subtitle)}}`, datesRight ? writer.linked(entry.location) : ''))
  }
  const meta = [entry.date, entry.location].filter(Boolean).join(' · ')
  if (!datesRight && meta) rows.push(`\\resumypar{${small}}{${writer.linked(meta)}}`)

  rows.forEach((latex, index) => blocks.add(latex, { keepNext: index < rows.length - 1 }))
  if (entry.items.length > 0) addBullets(blocks, entry.items, writer)
}

function addBullets(blocks: Blocks, items: readonly TextItem[], writer: Writer): void {
  const { spacing, sizes } = writer.design
  const body = writer.style(sizes.body)
  items.forEach((item, index) => {
    blocks.add(`\\resumybullet{${body}}{${writer.linked(item.text)}}`, { top: index === 0 ? spacing.item * 2 : 0, bottom: spacing.item })
  })
}
