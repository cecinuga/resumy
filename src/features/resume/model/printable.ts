import { plainCharacters } from '../../../lib/text'
import { toHref } from './links'
import type { Basics, Block, Resume, Section } from './types'

/**
 * The resume as it is printed: hidden sections, empty fields, empty items
 * and empty blocks removed, text trimmed and in plain characters (see
 * plainCharacters). The preview and the PDF both render this, so they always
 * show the same content.
 */
export function printableResume(resume: Resume): Resume {
  const sections: Section[] = resume.sections
    .filter((section) => !section.hidden)
    .map((section) => ({
      ...section,
      title: clean(section.title),
      blocks: section.blocks.map(printableBlock).filter((block): block is Block => block !== null),
    }))
    .filter((section) => section.blocks.length > 0)

  return { ...resume, basics: printableBasics(resume.basics), sections }
}

/** A field as it is printed. */
function clean(text: string): string {
  return plainCharacters(text).trim()
}

function printableBasics(basics: Basics): Basics {
  return {
    ...basics,
    name: clean(basics.name),
    headline: clean(basics.headline),
    email: clean(basics.email),
    phone: clean(basics.phone),
    location: clean(basics.location),
    links: trimItems(basics.links),
  }
}

function printableBlock(block: Block): Block | null {
  switch (block.type) {
    case 'entry': {
      const entry = {
        ...block,
        title: clean(block.title),
        subtitle: clean(block.subtitle),
        date: clean(block.date),
        location: clean(block.location),
        items: trimItems(block.items),
      }
      const isEmpty = !entry.title && !entry.subtitle && !entry.date && !entry.location && !entry.items.length
      return isEmpty ? null : entry
    }
    case 'text': {
      const text = clean(block.text)
      return text ? { ...block, text } : null
    }
    case 'list': {
      const items = trimItems(block.items)
      return items.length ? { ...block, items } : null
    }
    case 'tags': {
      const items = trimItems(block.items)
      return items.length ? { ...block, label: clean(block.label), items } : null
    }
  }
}

function trimItems<T extends { text: string }>(items: readonly T[]): T[] {
  return items.map((item) => ({ ...item, text: clean(item.text) })).filter((item) => item.text)
}

/** Every piece of text a resume prints, in any order. Pass the printable resume. */
export function printedText({ basics, sections }: Resume): string {
  const parts = [basics.name, basics.headline, basics.email, basics.phone, basics.location, ...basics.links.map((link) => link.text)]
  for (const section of sections) {
    parts.push(section.title)
    for (const block of section.blocks) {
      if (block.type === 'entry') parts.push(block.title, block.subtitle, block.date, block.location)
      if (block.type === 'text') parts.push(block.text)
      if (block.type === 'tags') parts.push(block.label)
      if (block.type !== 'text') parts.push(...block.items.map((item) => item.text))
    }
  }
  return parts.join('\n')
}

/** Contact details in display order, with the link each one opens. */
export function contactEntries(basics: Basics): { key: string; text: string; href?: string }[] {
  const entries: { key: string; text: string; href?: string }[] = []
  if (basics.email) entries.push({ key: 'email', text: basics.email, href: `mailto:${basics.email}` })
  if (basics.phone) entries.push({ key: 'phone', text: basics.phone, href: `tel:${basics.phone.replace(/[^\d+]/g, '')}` })
  if (basics.location) entries.push({ key: 'location', text: basics.location })
  for (const link of basics.links) {
    entries.push({ key: link.id, text: link.text, href: toHref(link.text) })
  }
  return entries
}
