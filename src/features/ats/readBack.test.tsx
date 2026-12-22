// @vitest-environment node
import { renderToBuffer } from '@react-pdf/renderer'
import path from 'node:path'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, describe, expect, it } from 'vitest'
import { sampleResume } from '../../test/sampleResume'
import { registerPdfFonts } from '../export/pdfFonts'
import { ResumeDocument } from '../export/ResumeDocument'
import { parseResume } from '../import/parseResume'
import { extractTextLines } from '../import/pdfExtract'
import type { EntryBlock } from '../resume/model/types'
import { compareReadBack } from './readBack'

beforeAll(async () => {
  // In Node, pdf.js runs its worker on the main thread.
  const worker: unknown = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  Object.assign(globalThis, { pdfjsWorker: worker })
  registerPdfFonts((fileName, packageName) => path.resolve('node_modules/@fontsource', packageName, 'files', fileName))
})

describe('compareReadBack', () => {
  it.each(['professional', 'classic', 'modern', 'compact', 'elegant'] as const)(
    'finds every detail of a resume in its own PDF (%s)',
    async (template) => {
      const resume = sampleResume({ template })
      const pdf = await renderToBuffer(<ResumeDocument resume={resume} />)
      const read = parseResume(await extractTextLines(pdfjs, new Uint8Array(pdf)))
      const { total, lost } = compareReadBack(resume, read)
      expect(lost).toEqual([])
      expect(total).toBeGreaterThan(35)
    },
  )

  it('reports details that are missing or in the wrong field', () => {
    const resume = sampleResume()
    const read = structuredClone(resume)
    read.basics.phone = ''
    const job = read.sections[1]!.blocks[1] as EntryBlock
    ;[job.title, job.subtitle] = [job.subtitle, job.title]
    read.sections[4]!.title = 'Something else'

    const { lost } = compareReadBack(resume, read)
    expect(lost.map(({ label, value }) => [label, value])).toEqual([
      ['Phone', '+39 333 123 4567'],
      ['Title', 'Frontend Developer'],
      ['Organization of “Frontend Developer”', 'ShopFast'],
      ['Section', 'Certifications'],
      ['Bullet', 'AWS Certified Developer – Associate (2022)'],
    ])
  })

  it('does not mind different spaces, dashes and capitals', () => {
    const read = sampleResume()
    read.sections[0]!.title = 'SUMMARY'
    ;(read.sections[1]!.blocks[0] as EntryBlock).date = 'Mar 2021 - Present'
    expect(compareReadBack(sampleResume(), read).lost).toEqual([])
  })
})
