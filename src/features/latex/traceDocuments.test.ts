// @vitest-environment node
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'vitest'
import { documentFiles, samplePhoto } from '../../test/latex'
import { sampleResume } from '../../test/sampleResume'
import { RESUME_FONTS } from '../resume/design/fonts'
import { TEMPLATES } from '../resume/design/templates'
import { createListBlock, createSection } from '../resume/model/factories'
import { resumeToLatex } from './resumeToLatex'

/**
 * Not a test: writes documents covering every template, font and feature,
 * for `node scripts/texlive.mjs --trace` to find the TeX Live files they read.
 *   TEXLIVE_TRACE_DIR=<dir> npx vitest run src/features/latex/traceDocuments.test.ts
 */
const out = process.env.TEXLIVE_TRACE_DIR

describe.runIf(out)('trace documents', () => {
  it('writes them', async () => {
    const photo = await samplePhoto()
    const documents = TEMPLATES.flatMap((template) =>
      RESUME_FONTS.map((font) => {
        const resume = sampleResume({ template: template.id, font: font.id, paper: font.id === 'inter' ? 'letter' : 'a4' })
        resume.basics.photo = photo
        resume.sections.push(createSection('Team', [createListBlock(['Łukasz Żółć', 'Олена Шевченко', 'Nguyễn Thị Hương', 'Γιώργος', 'https://example.com/a_b?x=1&y=2#frag'])]))
        return { name: `${template.id}-${font.id}`, document: resumeToLatex(resume) }
      }),
    )
    for (const { name, document } of documents) {
      const folder = path.join(out!, name)
      await mkdir(path.join(folder, 'fonts'), { recursive: true })
      await writeFile(path.join(folder, 'main.tex'), document.source)
      for (const [file, bytes] of Object.entries(await documentFiles(document))) await writeFile(path.join(folder, file), bytes)
    }
  }, 60_000)
})
