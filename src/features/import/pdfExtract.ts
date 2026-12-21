import type { getDocument as GetDocument, OPS as PdfOps, PDFPageProxy } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import type { PageViewport } from 'pdfjs-dist/types/src/display/page_viewport'
import { arrangePage, type KnownSplits } from './layout'
import { addShapeBullets, closeLetterSpacing, isLetterSpaced, removePageFurniture, restoreControls, type Shape, type TextFragment, type TextLine } from './textLines'

/** A resume never needs more pages than this; the rest is ignored. */
const MAX_PAGES = 10

/** Weights and slants as font names spell them, the short LaTeX ones included ("CMBX10", "SFTI1000"). */
const BOLD_FONT = /bold|black|heavy|demi|medi|(?:cm|sf|ec|lm)(?:ss)?bx|bx\d/i
const ITALIC_FONT = /ital|obli|slant|(?:cm|sf|ec)(?:ti|sl|ssi)|[-_]it\b/i
/** Fonts that draw icons: a phone, an envelope, the LinkedIn logo... */
const ICON_FONT = /awesome|icon(?!d)|marvosym|glyphs|material|fontello|socicon|academicons|octicon|feather/i
/** Fonts of symbols whose characters are bullets when they open a line. */
const SYMBOL_FONT = /wingding|webding|symbol|dingbat/i
/** Emoji and dingbats that stand for a word: a calendar before the dates, a pin before the place. */
const PICTOGRAPH = /^(?:(?![©®™])[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D\s])+$/u
/** Icon fonts are also used for bullets, which must stay. */
const BULLET_GLYPH = /^[•●○◦▪■□‣⁃·►▸▶➢➤❖◆◇♦–-]$/u

/** Shapes larger than this (in points) are never bullets; skipping them early keeps the scan cheap. */
const MAX_SHAPE_SIZE = 12

/** The parts of pdf.js this module uses, passed in so the browser can use its worker build and tests the Node build. */
export interface PdfJs {
  getDocument: typeof GetDocument
  OPS: typeof PdfOps
}

/** Extracts the lines of text of a PDF, in the order a person reads them. */
export async function extractTextLines(pdfjs: PdfJs, data: Uint8Array): Promise<TextLine[]> {
  const task = pdfjs.getDocument({
    data,
    // Font names (e.g. "Calibri-Bold") tell headings and titles apart.
    fontExtraProperties: true,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  })

  try {
    const pdf = await task.promise
    const pageCount = Math.min(pdf.numPages, MAX_PAGES)
    const main: TextLine[] = []
    const side: TextLine[] = []
    const known: KnownSplits = { columns: [], gutters: [] }
    for (let number = 1; number <= pageCount; number += 1) {
      const page = await pdf.getPage(number)
      const text = arrangePage(await readFragments(page, pdfjs.OPS), number, known)
      // The main text runs on from page to page; sidebars come after all of it.
      main.push(...text.main)
      side.push(...text.side)
      page.cleanup()
    }
    return removePageFurniture([...main, ...side], pageCount)
  } finally {
    await task.destroy()
  }
}

interface FontStyle {
  bold: boolean
  italic: boolean
  icons: boolean
  symbols: boolean
}

const PLAIN: FontStyle = { bold: false, italic: false, icons: false, symbols: false }

async function readFragments(page: PDFPageProxy, ops: typeof PdfOps): Promise<TextFragment[]> {
  // Parsing the drawing operations loads the page's fonts, which exposes their names.
  const operators = await page.getOperatorList()
  const content = await page.getTextContent()
  const viewport = page.getViewport({ scale: 1 })
  const links = await readLinks(page, viewport)
  const styles = new Map<string, FontStyle>()

  const styleOf = (fontName: string): FontStyle => {
    let style = styles.get(fontName)
    if (!style) {
      style = PLAIN
      if (page.commonObjs.has(fontName)) {
        const font = page.commonObjs.get(fontName) as { name?: string; bold?: boolean; italic?: boolean } | null
        const name = font?.name ?? ''
        style = {
          bold: Boolean(font?.bold) || BOLD_FONT.test(name),
          italic: Boolean(font?.italic) || ITALIC_FONT.test(name),
          icons: ICON_FONT.test(name),
          symbols: SYMBOL_FONT.test(name),
        }
      }
      styles.set(fontName, style)
    }
    return style
  }

  let drawn: string | null = null
  const closeSpacing = (text: string): string => {
    if (!isLetterSpaced(text)) return text
    drawn ??= readDrawnText(operators, ops)
    return closeLetterSpacing(text, drawn)
  }

  const fragments: TextFragment[] = []
  for (const item of content.items) {
    if (!('str' in item)) continue
    const [a, b, c, d, e, f] = (item as TextItem).transform as number[]
    // Skip rotated text, such as vertical labels in the margin.
    if (Math.abs(b ?? 0) > Math.abs(a ?? 0) * 0.1) continue
    const [x = 0, y = 0] = viewport.convertToViewportPoint(e ?? 0, f ?? 0)
    const { bold, italic, icons, symbols } = styleOf(item.fontName)
    const text = closeSpacing(restoreControls(item.str))
    const glyph = text.trim()
    const icon = glyph !== '' && (icons || PICTOGRAPH.test(glyph)) && !BULLET_GLYPH.test(glyph)
    const fontSize = Math.hypot(c ?? 0, d ?? 0) || Math.hypot(a ?? 0, b ?? 0)
    const middle = { x: x + item.width / 2, y: y - fontSize * 0.3 }
    const link = glyph && !icon ? links.find(({ box }) => middle.x >= box[0] && middle.x <= box[2] && middle.y >= box[1] && middle.y <= box[3]) : undefined
    fragments.push({
      text: symbols && glyph.length === 1 && !/[\p{L}\p{N}]/u.test(glyph) ? '•' : text,
      x,
      y,
      width: item.width,
      fontSize,
      bold,
      italic,
      font: item.fontName,
      ...(link ? { link: link.url } : {}),
      ...(icon ? { icon } : {}),
    })
  }
  return addShapeBullets(fragments, findSmallShapes(operators, ops, viewport))
}

/** All the text the page draws, in drawing order, without the spaces that pdf.js adds between distant letters. */
function readDrawnText({ fnArray, argsArray }: { fnArray: number[]; argsArray: unknown[] }, ops: typeof PdfOps): string {
  let text = ''
  fnArray.forEach((fn, index) => {
    if (fn !== ops.showText && fn !== ops.showSpacedText) return
    const [glyphs] = argsArray[index] as [({ unicode?: string } | number | null)[]]
    for (const glyph of glyphs) if (glyph && typeof glyph === 'object') text += glyph.unicode ?? ''
  })
  return text
}

interface PageLink {
  url: string
  /** Left, top, right, bottom, from the top of the page. */
  box: [number, number, number, number]
}

/** Links on the page. "LinkedIn" is often all that is printed, with the address only in the link. */
async function readLinks(page: PDFPageProxy, viewport: PageViewport): Promise<PageLink[]> {
  try {
    const annotations = (await page.getAnnotations()) as { url?: string; rect?: number[] }[]
    return annotations.flatMap(({ url, rect }) => {
      if (!url || !/^(?:https?|mailto|tel):/i.test(url) || rect?.length !== 4) return []
      const [x1 = 0, y1 = 0] = viewport.convertToViewportPoint(rect[0]!, rect[1]!)
      const [x2 = 0, y2 = 0] = viewport.convertToViewportPoint(rect[2]!, rect[3]!)
      return [{ url, box: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)] as PageLink['box'] }]
    })
  } catch {
    // A broken annotation is no reason to refuse the resume.
    return []
  }
}

type Matrix = [number, number, number, number, number, number]

/** The transform `inner` applied first, then `outer`. */
function multiply(outer: Matrix, inner: readonly number[]): Matrix {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = inner
  return [
    outer[0] * a + outer[2] * b,
    outer[1] * a + outer[3] * b,
    outer[0] * c + outer[2] * d,
    outer[1] * c + outer[3] * d,
    outer[0] * e + outer[2] * f + outer[4],
    outer[1] * e + outer[3] * f + outer[5],
  ]
}

/**
 * Small filled shapes and images on the page, where bullets drawn without
 * text are found. Follows the current transform through the drawing
 * operations to place them in page coordinates.
 */
function findSmallShapes(
  { fnArray, argsArray }: { fnArray: number[]; argsArray: unknown[] },
  ops: typeof PdfOps,
  viewport: PageViewport,
): Shape[] {
  const fills = new Set<number>([ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke])
  const images = new Set<number>([ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageMaskXObject])
  const shapes: Shape[] = []
  const stack: Matrix[] = []
  let matrix: Matrix = [1, 0, 0, 1, 0, 0]

  const add = (box: readonly number[], transform: Matrix) => {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = box
    const corners = [
      [x1, y1],
      [x2, y2],
      [x1, y2],
      [x2, y1],
    ].map(([x = 0, y = 0]) =>
      viewport.convertToViewportPoint(transform[0] * x + transform[2] * y + transform[4], transform[1] * x + transform[3] * y + transform[5]),
    )
    const xs = corners.map(([x = 0]) => x)
    const ys = corners.map(([, y = 0]) => y)
    const shape = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
    if (shape.width > 0 && shape.height > 0 && shape.width <= MAX_SHAPE_SIZE && shape.height <= MAX_SHAPE_SIZE) shapes.push(shape)
  }

  fnArray.forEach((fn, index) => {
    const args = argsArray[index] as unknown[] | null
    if (fn === ops.save) stack.push(matrix)
    else if (fn === ops.restore) matrix = stack.pop() ?? matrix
    else if (fn === ops.transform && args) matrix = multiply(matrix, args as number[])
    else if (fn === ops.paintFormXObjectBegin) {
      stack.push(matrix)
      if (Array.isArray(args?.[0])) matrix = multiply(matrix, args[0] as number[])
    } else if (fn === ops.paintFormXObjectEnd) matrix = stack.pop() ?? matrix
    else if (fn === ops.constructPath && args) {
      // [painting operator, path data, bounding box of the path]
      const [paint, , box] = args as [number, unknown, ArrayLike<number> | null]
      if (fills.has(paint) && box) add(Array.from(box), matrix)
    } else if (images.has(fn)) {
      // An image fills the unit square of the current transform.
      add([0, 0, 1, 1], matrix)
    }
  })
  return shapes
}
