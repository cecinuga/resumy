import { describe, expect, it } from 'vitest'
import { arrangePage } from './layout'
import type { TextFragment, TextLine } from './textLines'

const fragment = (text: string, x: number, y: number, extra: Partial<TextFragment> = {}): TextFragment => ({
  text,
  x,
  y,
  width: text.length * 5,
  fontSize: 10,
  bold: false,
  ...extra,
})

const HEADINGS = ['Experience', 'Contact', 'Skills', 'Languages']

/** One fragment per row, from the top of the page down, with bold section names. */
const rows = (x: number, texts: readonly string[]) => texts.map((text, index) => fragment(text, x, 60 + index * 16, { bold: HEADINGS.includes(text) }))

const texts = (lines: readonly TextLine[]) => lines.map((line) => line.text)

describe('arrangePage', () => {
  it('reads a sidebar on its own, not across the page', () => {
    const story = ['Experience', 'Senior Engineer', 'Acme, Milan', 'Led the move of the shop to a new platform', 'Halved the time a release takes for six teams', 'Engineer', 'Initech, Turin', 'Wrote the billing service from the ground up']
    const aside = ['Contact', '+39 333 123 4567', 'Milan, Italy', 'Skills', 'TypeScript', 'React', 'Languages', 'Italian']
    const { main, side } = arrangePage([...rows(40, aside), ...rows(200, story)], 1)
    expect(texts(main)).toEqual(story)
    expect(texts(side)).toEqual(aside)
  })

  it('reads a narrow column of dates with the text beside it', () => {
    const fragments = ['2019 – 2021', '2016 – 2019', '2014 – 2016', '2012 – 2014'].flatMap((date, index) => [
      fragment(date, 40, 100 + index * 45),
      fragment(`Engineer at company number ${index}`, 140, 100 + index * 45, { bold: true }),
      fragment('Built and ran the systems the company sells', 140, 114 + index * 45),
    ])
    const { main, side } = arrangePage(fragments, 1)
    expect(side).toEqual([])
    expect(main).toHaveLength(8)
    expect(main[0]!.cells).toMatchObject([
      { text: '2019 – 2021', gutter: true },
      { text: 'Engineer at company number 0', gutter: false },
    ])
  })
})
