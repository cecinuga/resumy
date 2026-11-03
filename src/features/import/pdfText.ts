import { getDocument, OPS } from '../../lib/pdfjs'
import { extractTextLines } from './pdfExtract'
import type { TextLine } from './textLines'

export function readPdfLines(data: Uint8Array): Promise<TextLine[]> {
  return extractTextLines({ getDocument, OPS }, data)
}
