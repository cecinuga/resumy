import { describe, expect, it } from 'vitest'
import { arrangePage } from './layout'
import { addShapeBullets, buildLine, closeLetterSpacing, removePageFurniture, type Shape, type TextFragment, type TextLine } from './textLines'

const fragment = (text: string, x: number, y: number, extra: Partial<TextFragment> = {}): TextFragment => ({
  text,
  x,
  y,
  width: text.length * 5,
  fontSize: 10,
  bold: false,
  ...extra,
})

describe('buildLine', () => {
  it('joins fragments on one baseline and adds missing spaces', () => {
    const line = buildLine([fragment('Senior', 50, 100), fragment('Engineer', 85, 100.5)], { page: 1 })
    expect(line).toMatchObject({ text: 'Senior Engineer', segments: ['Senior Engineer'], x: 50, page: 1, column: 'main' })
  })

  it('splits a line into cells at wide gaps, such as right-aligned dates', () => {
    const line = buildLine([fragment('Engineer', 50, 100), fragment('2020 – 2024', 450, 100)], { page: 1 })
    expect(line?.segments).toEqual(['Engineer', '2020 – 2024'])
  })

  it('needs less room to set dates or text of another size apart', () => {
    const near = buildLine([fragment('Engineer', 50, 100), fragment('2020 – 2024', 95, 100)], { page: 1 })
    expect(near?.segments).toEqual(['Engineer', '2020 – 2024'])
  })

  it('treats icons as separators without text', () => {
    const line = buildLine([fragment('x', 50, 100, { icon: true }), fragment('555 0100', 58, 100), fragment('y', 100, 100, { icon: true }), fragment('Rome', 108, 100)], { page: 1 })
    expect(line?.segments).toEqual(['555 0100', 'Rome'])
  })

  it('keeps the styles inside a cell apart', () => {
    const line = buildLine([fragment('Engineer', 50, 100, { bold: true }), fragment(', Acme', 90, 100)], { page: 1 })
    expect(line?.cells).toHaveLength(1)
    expect(line?.cells[0]?.runs.map((run) => [run.text, run.bold])).toEqual([['Engineer', true], [', Acme', false]])
  })

  it('weights size and boldness by characters', () => {
    const line = buildLine([fragment('A', 50, 100, { fontSize: 14, bold: true }), fragment('longer body text', 60, 100)], { page: 1 })
    expect(line).toMatchObject({ fontSize: 10, bold: false })
  })
})

describe('closeLetterSpacing', () => {
  it('closes spaced-out headings, finding the real spaces in what the page draws', () => {
    expect(closeLetterSpacing('E X P E R I E N C E')).toBe('EXPERIENCE')
    expect(closeLetterSpacing('S A L E S L E A D', 'JANE DOE SALES LEAD')).toBe('SALES LEAD')
    expect(closeLetterSpacing('S U M M A RY', 'SUMMARY')).toBe('SUMMARY')
  })

  it('leaves ordinary text and lone letters alone', () => {
    expect(closeLetterSpacing('Plan B')).toBe('Plan B')
    expect(closeLetterSpacing('A B', 'Tests A B')).toBe('A B')
    expect(closeLetterSpacing('R C')).toBe('R C')
  })
})

describe('addShapeBullets', () => {
  // A 3pt dot, as Chrome draws a list bullet, 8pt before 10pt text with its baseline at `y`.
  const dot = (y: number, x = 60): Shape => ({ x, y: y - 4.5, width: 3, height: 3 })
  const texts = (fragments: TextFragment[]) => arrangePage(fragments, 1).main.map((line) => line.text)

  it('turns a dot before the start of a line into a bullet', () => {
    const fragments = [fragment('WebAgency', 57, 100), fragment('Built a design system', 71, 114)]
    expect(texts(addShapeBullets(fragments, [dot(114)]))).toEqual(['WebAgency', '• Built a design system'])
  })

  it('leaves the line alone when its dots are icons or ratings', () => {
    const fragments = [fragment('jane@doe.com', 71, 100), fragment('555 0100', 171, 100)]
    expect(texts(addShapeBullets(fragments, [dot(100), dot(100, 160)]))).toEqual(['jane@doe.com 555 0100'])
  })

  it('ignores dots inside a line and shapes too big for a bullet', () => {
    const fragments = [fragment('Go', 50, 100), fragment('expert', 71, 100), fragment('Intro', 71, 120)]
    const shapes = [dot(100), { x: 55, y: 110, width: 12, height: 12 }]
    expect(texts(addShapeBullets(fragments, shapes))).toEqual(['Go expert', 'Intro'])
  })
})

describe('removePageFurniture', () => {
  const line = (text: string, page: number): TextLine => ({
    text,
    segments: [text],
    cells: [{ text, x: 50, right: 200, fontSize: 10, runs: [{ text, bold: false, italic: false, font: '' }], gutter: false }],
    column: 'main',
    page,
    x: 50,
    right: 200,
    y: 10,
    fontSize: 10,
    bold: false,
  })

  it('drops page numbers and running headers but keeps their first occurrence', () => {
    const result = removePageFurniture(
      [line('Jane Doe', 1), line('Experience', 1), line('Page 1 of 2', 1), line('Jane Doe', 2), line('2 / 2', 2)],
      2,
    )
    expect(result.map((entry) => entry.text)).toEqual(['Jane Doe', 'Experience'])
  })
})
