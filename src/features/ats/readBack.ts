import { fieldIds } from '../editor/sheet/focus'
import { printableResume, printedText } from '../resume/model/printable'
import type { EntryBlock, Resume, Section } from '../resume/model/types'

/**
 * Compares a resume with what software reads back from its PDF: each detail
 * has to come back whole and in the right field.
 */

export interface Detail {
  /** "Email", "Dates of Frontend Developer"... */
  label: string
  value: string
  /** The field on the sheet it was written in. */
  field: string
}

export interface ReadBack {
  total: number
  lost: Detail[]
}

/** Letters and digits only: PDFs change spaces, dashes and capitals, not the content. */
const plain = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const same = (a: string, b: string) => plain(a) === plain(b)

const ENTRY_FIELDS = [
  ['title', 'Title'],
  ['subtitle', 'Organization'],
  ['date', 'Dates'],
  ['location', 'Location'],
] as const

const entriesOf = (section: Section | undefined) => (section?.blocks ?? []).filter((block): block is EntryBlock => block.type === 'entry')

export function compareReadBack(original: Resume, read: Resume): ReadBack {
  const resume = printableResume(original)
  const lost: Detail[] = []
  let total = 0
  const expect = (found: boolean, detail: Detail) => {
    total += 1
    if (!found) lost.push(detail)
  }

  for (const [key, label] of [['name', 'Name'], ['headline', 'Headline'], ['email', 'Email'], ['phone', 'Phone'], ['location', 'City']] as const) {
    const value = resume.basics[key]
    if (value) expect(same(value, read.basics[key]), { label, value, field: fieldIds.basics(key) })
  }
  for (const link of resume.basics.links) {
    expect(read.basics.links.some(({ text }) => same(text, link.text)), { label: 'Link', value: link.text, field: fieldIds.link(link.id) })
  }

  for (const section of resume.sections) {
    const readSection = read.sections.find(({ title }) => same(title, section.title))
    if (section.title) expect(readSection !== undefined, { label: 'Section', value: section.title, field: fieldIds.section(section.id) })
    const content = plain(readSection ? printedText({ ...read, sections: [readSection] }) : '')
    const isRead = (text: string) => content.includes(plain(text))

    for (const block of section.blocks) {
      if (block.type === 'text') expect(isRead(block.text), { label: 'Paragraph', value: block.text, field: fieldIds.block(block.id, 'text') })
      if (block.type === 'tags' && block.label) expect(isRead(block.label), { label: 'Group', value: block.label, field: fieldIds.block(block.id, 'label') })
      if (block.type === 'entry') {
        // The entry read back that shares the most fields with this one.
        const shared = (candidate: EntryBlock) => ENTRY_FIELDS.filter(([key]) => block[key] && same(block[key], candidate[key])).length
        const closest = entriesOf(readSection).reduce<EntryBlock | null>((best, one) => (!best || shared(one) > shared(best) ? one : best), null)
        for (const [key, label] of ENTRY_FIELDS) {
          const value = block[key]
          if (!value) continue
          const name = key === 'title' ? '' : block.title && ` of “${block.title}”`
          expect(closest !== null && same(value, closest[key]), { label: `${label}${name}`, value, field: fieldIds.block(block.id, key) })
        }
      }
      if (block.type !== 'text') {
        const label = block.type === 'tags' ? 'Item' : 'Bullet'
        for (const item of block.items) expect(isRead(item.text), { label, value: item.text, field: fieldIds.item(item.id) })
      }
    }
  }
  return { total, lost }
}
