// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, describe, expect, it } from 'vitest'
import people from '../../test/resumes/people.json'
import type { Block, EntryBlock, Resume } from '../resume/model/types'
import { matchHeading, type HeadingKind } from './headings'
import { parseResume } from './parseResume'
import { extractTextLines } from './pdfExtract'

/**
 * Imports PDFs made with other tools (LaTeX, LibreOffice, a browser) and checks that
 * every piece of information lands in the right field. The people are made
 * up; people.json holds what each resume says. File names read
 * "layout.person.pdf": drop a new pair in to cover another layout.
 */
const FOLDER = path.resolve('src/test/resumes')
const files = readdirSync(FOLDER).filter((file) => file.endsWith('.pdf'))

beforeAll(async () => {
  // In Node, pdf.js runs its worker on the main thread.
  const worker: unknown = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  Object.assign(globalThis, { pdfjsWorker: worker })
})

const blocks = (resume: Resume, kind: HeadingKind): Block[] => resume.sections.filter((section) => matchHeading(section.title) === kind).flatMap((section) => section.blocks)
const entries = (resume: Resume, kind: HeadingKind) => blocks(resume, kind).filter((block): block is EntryBlock => block.type === 'entry')
/** Layouts choose their own quotes, capitals and spacing. */
const plain = (text: string) => text.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').toLowerCase()
const digits = (text: string) => text.replace(/\D/g, '')
const years = (text: string) => text.match(/(?:19|20)\d\d/g) ?? []

describe('importing resumes made with other tools', () => {
  it.each(files)('%s', async (file) => {
    const person = people[file.split('.')[1] as keyof typeof people]
    const lines = await extractTextLines(pdfjs, new Uint8Array(readFileSync(path.join(FOLDER, file))))
    const text = plain(lines.map((line) => line.text).join(' '))
    const resume = parseResume(lines)

    expect(resume.basics.name).toBe(person.name)
    expect(resume.basics.email).toBe(person.email)
    expect(digits(resume.basics.phone)).toBe(digits(person.phone))
    expect(resume.basics.location).toContain(person.location.split(',')[0])

    for (const kind of ['experience', 'education'] as const) {
      const found = entries(resume, kind)
      // "Bachelor of Science in Computer Science" is "Bachelor of Science, Computer Science" to LinkedIn.
      const titles = (list: readonly { title: string }[]) => list.map(({ title }) => plain(title).replace(/, | in /g, ' '))
      expect(titles(found)).toEqual(titles(person[kind]))
      expect(found.map((entry) => plain(entry.subtitle))).toEqual(person[kind].map((entry) => plain(entry.org)))
      expect(found.map((entry) => years(entry.date))).toEqual(person[kind].map((entry) => [entry.from, entry.to].flatMap(years)))
      // Some layouts leave out the bullets, or the place of a school.
      const items = person[kind].map((entry) => entry.items.map(plain).filter((item) => text.includes(item.slice(0, 20))))
      expect(found.map((entry) => entry.items.map((item) => plain(item.text)))).toEqual(items)
      if (kind === 'experience') expect(found.map((entry) => entry.location.split(',')[0])).toEqual(person[kind].map((entry) => entry.location.split(',')[0]))
    }

    const skills = blocks(resume, 'skills').flatMap((block) => (block.type === 'tags' ? block.items.map((item) => item.text) : []))
    // LinkedIn prints only the first three.
    expect(skills).toEqual(expect.arrayContaining(file.startsWith('linkedin') ? person.skills.slice(0, 3) : person.skills))
  })
})
