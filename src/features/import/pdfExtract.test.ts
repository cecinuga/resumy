// @vitest-environment node
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, describe, expect, it } from 'vitest'
import { extractTextLines } from './pdfExtract'

beforeAll(async () => {
  // In Node, pdf.js runs its worker on the main thread.
  const worker: unknown = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  Object.assign(globalThis, { pdfjsWorker: worker })
})

/** A one-page A4 PDF drawing `content` (PDF operators) with Helvetica as /F1. */
function pdfWithContent(content: string): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ]
  let text = '%PDF-1.4\n'
  const offsets = objects.map((body, index) => {
    const offset = text.length
    text += `${index + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const xref = text.length
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  text += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  text += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Uint8Array.from(Buffer.from(text, 'latin1'))
}

const line = (x: number, y: number, text: string) => `BT /F1 10 Tf ${x} ${y} Td (${text}) Tj ET`
/** A small filled square, as browsers draw list bullets when they print a web page. */
const dot = (x: number, y: number) => `${x} ${y} 3 3 re f`

describe('extractTextLines', () => {
  it('reads bullets drawn as shapes as bullets', async () => {
    const pdf = pdfWithContent(
      [
        line(40, 800, 'WebAgency'),
        dot(46, 785),
        line(57, 784, 'Built a design system shared by four teams'),
        dot(46, 771),
        line(57, 770, 'Cut load times by 30%'),
        line(40, 756, 'Italian'),
        // Two dots on a line are a rating, not a bullet.
        dot(80, 757),
        dot(87, 757),
      ].join('\n'),
    )
    const lines = await extractTextLines(pdfjs, pdf)
    expect(lines.map((line) => line.text)).toEqual([
      'WebAgency',
      '• Built a design system shared by four teams',
      '• Cut load times by 30%',
      'Italian',
    ])
  })
})
