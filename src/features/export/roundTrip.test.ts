// @vitest-environment node
import { readFile } from 'node:fs/promises'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, describe, expect, it } from 'vitest'
import { compileDocument, samplePhoto, texLive } from '../../test/latex'
import { sampleDesign, sampleResume } from '../../test/sampleResume'
import { extractTextLines } from '../import/pdfExtract'
import { parseResume } from '../import/parseResume'
import { resumeToLatex } from '../latex/resumeToLatex'
import { embedResume, readEmbeddedResume } from '../resume/model/embed'
import { createEmptyResume, createEntry, createItem, createListBlock, createSection, createTextBlock } from '../resume/model/factories'
import { printableResume } from '../resume/model/printable'
import type { Resume } from '../resume/model/types'

beforeAll(async () => {
  // In Node, pdf.js runs its worker on the main thread.
  const worker: unknown = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  Object.assign(globalThis, { pdfjsWorker: worker })
  await texLive()
}, 60_000)

/** The PDF as XeLaTeX makes it from the resume. */
const renderPdf = (resume: Resume) => compileDocument(resumeToLatex(resume))

async function renderAndRead(resume: Resume) {
  return extractTextLines(pdfjs, await renderPdf(resume))
}

/** The PDF as Resumy exports it: rendered, with the resume stored inside. */
async function exportPdf(resume: Resume, printed: Resume = resume) {
  return embedResume((await renderPdf(printed)).slice(), resume)
}

/** The resume restored from a PDF, if the PDF still prints what was stored. */
async function restore(pdf: Uint8Array) {
  const embedded = await readEmbeddedResume(pdf)
  const lines = await extractTextLines(pdfjs, pdf.slice())
  return embedded?.matches(lines.map((line) => line.text).join('\n')) ? embedded.resume : null
}

async function openPdf(resume: Resume) {
  return pdfjs.getDocument({ data: await renderPdf(resume) }).promise
}

/** The addresses the links on the first page open, in reading order. */
async function renderLinks(resume: Resume) {
  const page = await (await openPdf(resume)).getPage(1)
  const annotations = (await page.getAnnotations()) as { subtype: string; url?: string }[]
  return annotations.filter((annotation) => annotation.subtype === 'Link').map((annotation) => annotation.url)
}

/** The resume without its ids, which are made anew each time. */
function withoutIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutIds)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'id').map(([key, child]) => [key, withoutIds(child)]))
}

describe('exported PDF', { timeout: 30_000 }, () => {
  it('contains real, selectable text in reading order', async () => {
    const text = (await renderAndRead(sampleResume())).map((line) => line.text).join('\n')
    const expectedOrder = [
      'Giulia Rossi',
      'Senior Frontend Engineer',
      'giulia.rossi@example.com',
      'Summary',
      'Experience',
      'Fintech Labs',
      'Led the migration of a 200k-line codebase',
      'ShopFast',
      'Education',
      'Politecnico di Milano',
      'Skills',
      'Languages: TypeScript, JavaScript, CSS, HTML',
    ]
    let cursor = -1
    for (const fragment of expectedOrder) {
      const index = text.indexOf(fragment, cursor + 1)
      expect(index, `"${fragment}" after position ${cursor}`).toBeGreaterThan(cursor)
      cursor = index
    }
    // No ligature glyphs or hyphenation artefacts.
    expect(text).not.toMatch(/[ﬀ-ﬆ]/)
    expect(text).toContain('Reduced page load time by 1.2 seconds on mobile by optimizing images and fonts.')
  })

  it('prints the characters LaTeX treats as commands as typed', async () => {
    const typed = String.raw`50% of {users} pay $5 & up, #1 in C_sharp^2 ~ \n -- "quotes" 'single' --- ...`
    const resume = sampleResume()
    resume.sections = [createSection('Summary', [createTextBlock(typed)])]
    const text = (await renderAndRead(resume)).map((line) => line.text).join(' ')
    expect(text).toContain(typed)
  })

  it.each(['professional', 'classic', 'modern', 'compact', 'elegant'] as const)(
    'round-trips through the importer with the %s template',
    async (template) => {
      const original = sampleResume({ template })
      const imported = parseResume(await renderAndRead(original))

      expect(imported.basics).toMatchObject({
        name: 'Giulia Rossi',
        headline: 'Senior Frontend Engineer',
        email: 'giulia.rossi@example.com',
        phone: '+39 333 123 4567',
        location: 'Milan, Italy',
      })
      expect(imported.basics.links.map((link) => link.text)).toEqual(['linkedin.com/in/giuliarossi', 'github.com/giuliarossi'])
      expect(imported.sections.map((section) => section.title.toLowerCase())).toEqual([
        'summary',
        'experience',
        'education',
        'skills',
        'certifications',
        'languages',
      ])

      const experience = imported.sections[1]!.blocks
      expect(experience).toHaveLength(2)
      expect(experience[0]).toMatchObject({
        type: 'entry',
        title: 'Senior Frontend Engineer',
        subtitle: 'Fintech Labs',
        date: 'Mar 2021 – Present',
        location: 'Milan, Italy',
      })
      const originalJob = original.sections[1]!.blocks[0]
      if (experience[0]?.type !== 'entry' || originalJob?.type !== 'entry') throw new Error('expected entries')
      expect(experience[0].items.map((item) => item.text)).toEqual(originalJob.items.map((item) => item.text))

      const skills = imported.sections[3]!.blocks
      expect(skills).toMatchObject([
        { type: 'tags', label: 'Languages', items: [{ text: 'TypeScript' }, { text: 'JavaScript' }, { text: 'CSS' }, { text: 'HTML' }] },
        { type: 'tags', label: 'Tools', items: [{ text: 'React' }, { text: 'Vite' }, { text: 'Node.js' }, { text: 'Playwright' }] },
      ])
    },
  )

  it.each(['professional', 'elegant'] as const)('makes web addresses and emails clickable without changing the text (%s)', async (template) => {
    const resume = sampleResume({ template })
    resume.sections = [
      createSection('Summary', [createTextBlock('Portfolio at https://giuliarossi.dev/work. Node.js and ASP.NET stay text.')]),
      createSection('Projects', [
        createEntry({ title: 'resumy.app', subtitle: 'Side project' }, ['Cut bundle size by 38% (see github.com/acme/checkout).']),
        createListBlock(['Questions? Write to hello@example.com']),
      ]),
    ]

    expect(await renderLinks(resume)).toEqual([
      'mailto:giulia.rossi@example.com',
      'tel:+393331234567',
      'https://linkedin.com/in/giuliarossi',
      'https://github.com/giuliarossi',
      'https://giuliarossi.dev/work',
      // pdf.js reads a bare host back with a trailing slash.
      'https://resumy.app/',
      'https://github.com/acme/checkout',
      'mailto:hello@example.com',
    ])
    const text = (await renderAndRead(resume)).map((line) => line.text).join('\n')
    expect(text).toContain('Portfolio at https://giuliarossi.dev/work. Node.js and ASP.NET stay text.')
    expect(text).toContain('Cut bundle size by 38% (see github.com/acme/checkout).')
    expect(text).toContain('Questions? Write to hello@example.com')
  })

  it.each(['professional', 'classic', 'elegant'] as const)('wraps a long contact line between contacts, without hyphens (%s)', async (template) => {
    const resume = sampleResume({ template })
    resume.basics.email = 'giulia.rossi.portfolio@example.com'
    resume.basics.links = [createItem('linkedin.com/in/giuliarossi-frontend'), createItem('github.com/giuliarossi'), createItem('giuliarossi.dev')]
    const lines = (await renderAndRead(resume)).map((line) => line.text)
    const contactLines = lines.slice(lines.indexOf('Senior Frontend Engineer') + 1, lines.indexOf('Summary'))

    expect(contactLines.length).toBeGreaterThan(1)
    expect(contactLines.join(' ')).not.toContain('-  ')
    for (const line of contactLines) {
      // The separator ends a line, never starts one, and no hyphen is added after it.
      expect(line).not.toMatch(/^·|·\s*-$/)
    }
    expect(contactLines.join(' ')).toMatch(/linkedin\.com\/in\/giuliarossi-frontend\s+·\s+github\.com\/giuliarossi/)
    expect(await renderLinks(resume)).toContain('https://giuliarossi.dev/')
  })

  it.each(['professional', 'classic', 'modern', 'compact', 'elegant'] as const)(
    'carries the resume inside, so uploading it restores it exactly (%s)',
    async (template) => {
      const original = sampleResume({ template, accent: '#7A2E3A', textSize: 'small' })
      // A bare city, which reading the layout alone would take for part of the company.
      const job = original.sections[1]!.blocks[0]
      if (job?.type === 'entry') job.location = 'Milan'
      original.sections.push({ ...createSection('Hidden notes', [createTextBlock('Not for this application')]), hidden: true })

      const pdf = await exportPdf(original)
      // Still an ordinary PDF with the same text.
      expect((await extractTextLines(pdfjs, pdf.slice())).map((line) => line.text)).toContain('Giulia Rossi')
      // Exactly what the PDF prints: hidden sections stay out of it.
      expect(await restore(pdf)).toEqual(printableResume(original))
    },
  )

  it('reads the layout instead when the PDF was edited after export', async () => {
    const original = sampleResume()
    const edited = sampleResume()
    edited.basics.headline = 'Staff Frontend Engineer'
    expect(await restore(await exportPdf(original, edited))).toBeNull()
  })

  it('still restores the PDFs Resumy made before it used LaTeX', async () => {
    const pdf = new Uint8Array(await readFile('src/test/fixtures/react-pdf-resume.pdf'))
    expect(withoutIds(await restore(pdf))).toEqual(withoutIds(printableResume(sampleResume({ template: 'professional' }))))
  })

  it.each(['source-sans', 'inter', 'nunito-sans', 'source-serif', 'eb-garamond'] as const)(
    'prints Latin Extended, Cyrillic, Greek and Vietnamese text as typed (%s)',
    async (font) => {
      const names = ['Łukasz Żółć', 'Олена Шевченко', 'Nguyễn Thị Hương']
      // Nunito Sans has no Greek letters (the download warns about them instead).
      if (font !== 'nunito-sans') names.push('Γιώργος Παπαδόπουλος')
      const resume = createEmptyResume({ ...sampleDesign, font })
      resume.basics.name = names[0]!
      resume.sections = [createSection('Team', [createListBlock(names.slice(1))])]
      const text = (await renderAndRead(resume)).map((line) => line.text.normalize('NFC')).join('\n')
      for (const name of names) expect(text).toContain(name)
    },
  )

  it('describes itself: title, author, keywords and the language it is written in', async () => {
    const english = await (await openPdf(sampleResume())).getMetadata()
    expect(english.info).toMatchObject({
      Title: 'Giulia Rossi – Resume',
      Author: 'Giulia Rossi',
      Subject: 'Senior Frontend Engineer',
      Creator: 'Resumy',
      Language: 'en',
    })
    expect((english.info as { Keywords?: string }).Keywords).toMatch(/^TypeScript, JavaScript, CSS, HTML, React/)
    const italian = sampleResume()
    italian.sections = [createSection('Profilo', [createTextBlock('Sviluppatrice con esperienza nella progettazione di interfacce per la banca e per il settore pubblico.')])]
    expect((await (await openPdf(italian)).getMetadata()).info).toMatchObject({ Language: 'it' })
  })

  it.each(['professional', 'elegant'] as const)('renders sparse resumes (%s)', async (template) => {
    const empty = createEmptyResume({ ...sampleDesign, template })
    expect((await openPdf(empty)).numPages).toBe(1)
    const resume = createEmptyResume({ ...sampleDesign, template })
    resume.sections = [createSection('Experience', [createEntry({ title: 'Engineer' }, ['Built things']), createEntry({ date: '2020' }, [])])]
    expect((await renderAndRead(resume)).map((line) => line.text)).toEqual(['Experience', 'Engineer', '• Built things', '2020'])
  })

  it.each(['professional', 'classic'] as const)('draws the photo, clipped to its shape (%s)', async (template) => {
    const resume = sampleResume({ template })
    resume.basics.photo = await samplePhoto()
    const page = await (await openPdf(resume)).getPage(1)
    const { fnArray } = await page.getOperatorList()
    expect(fnArray).toContain(pdfjs.OPS.paintImageXObject)
    expect(fnArray).toContain(pdfjs.OPS.clip)
    expect((await renderAndRead(resume)).map((line) => line.text)[0]).toBe('Giulia Rossi')
  })

  it('moves a heading to the next page with its section, and keeps bullets whole', async () => {
    const resume = sampleResume()
    const experience = resume.sections[1]!
    for (let index = 0; index < 8; index += 1) {
      experience.blocks.push(
        createEntry({ title: `Engineer ${index}`, subtitle: 'Company', date: '2020 – 2021' }, [
          'Shipped a feature that many people use every day, in a team of six, with a long description that wraps onto a second line.',
          'Another bullet point.',
        ]),
      )
    }
    const lines = await renderAndRead(resume)
    const pages = Math.max(...lines.map((line) => line.page))
    expect(pages).toBeGreaterThan(1)
    for (let page = 1; page <= pages; page += 1) {
      const onPage = lines.filter((line) => line.page === page).map((line) => line.text)
      // No page ends with a heading or an entry title alone, nor starts with the second line of a bullet.
      expect(['Summary', 'Experience', 'Education', 'Skills', 'Certifications', 'Languages']).not.toContain(onPage.at(-1))
      if (page > 1) expect(onPage[0]).not.toMatch(/^second line|^wraps onto/)
    }
  })
})
