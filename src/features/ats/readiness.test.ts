// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { sampleResume } from '../../test/sampleResume'
import { fieldIds } from '../editor/sheet/focus'
import { createEmptyResume, createEntry, createSection, createTagsBlock, createTextBlock } from '../resume/model/factories'
import type { EntryBlock, Resume } from '../resume/model/types'
import { scoreReadiness, toImprove } from './readiness'

const today = new Date(2026, 11, 21)
const score = (resume: Resume) => scoreReadiness(resume, today).score
const failing = (resume: Resume) => toImprove(scoreReadiness(resume, today)).map(({ check }) => check.id)
const jobsOf = (resume: Resume) => resume.sections[1]!.blocks as EntryBlock[]

/** The sample resume with one more skill used at work: nothing left to improve. */
function completeResume(): Resume {
  const resume = sampleResume()
  jobsOf(resume)[1]!.items[0]!.text += ' Built with React.'
  jobsOf(resume)[1]!.items[1]!.text += ' Presented the results every quarter to the management team and shared them with the other teams.'
  return resume
}

describe('scoreReadiness', () => {
  it('is worth 100 points in all, and gives them all to a complete resume', () => {
    const { checks } = scoreReadiness(completeResume(), today)
    expect(checks.reduce((sum, { points }) => sum + points, 0)).toBe(100)
    expect(failing(completeResume())).toEqual([])
    expect(score(completeResume())).toBe(100)
  })

  it('scores close to nothing for an empty resume', () => {
    expect(score(createEmptyResume(sampleResume().design))).toBeLessThan(5)
  })

  it.each<[string, string, (resume: Resume) => void]>([
    ['email', 'no email', (resume) => (resume.basics.email = '')],
    ['email', 'a broken email', (resume) => (resume.basics.email = 'giulia.rossi at example')],
    ['phone', 'no phone', (resume) => (resume.basics.phone = '')],
    ['job-titles', 'a job without a title', (resume) => (jobsOf(resume)[1]!.title = '')],
    ['job-companies', 'a job without a company', (resume) => (jobsOf(resume)[0]!.subtitle = ' ')],
    ['job-dates', 'a job without an end date', (resume) => (jobsOf(resume)[1]!.date = 'Jan 2017')],
    ['job-months', 'dates without months', (resume) => (jobsOf(resume)[1]!.date = '2017 – 2021')],
    ['job-order', 'the oldest job first', (resume) => void jobsOf(resume).reverse()],
    ['job-details', 'a job without bullets', (resume) => (jobsOf(resume)[0]!.items = [])],
    ['headings', 'an unusual heading', (resume) => (resume.sections[4]!.title = 'Shiny badges')],
    ['repeated-sections', 'two sections of a kind', (resume) => (resume.sections[4]!.title = 'Technical skills')],
    ['characters', 'rating stars', (resume) => (resume.sections[4]!.blocks = [createTextBlock('English ★★★★☆')])],
    ['characters', 'spaced letters', (resume) => (resume.basics.headline = 'E N G I N E E R')],
    ['photo', 'a photo', (resume) => (resume.basics.photo = 'data:image/jpeg;base64,AA==')],
    ['personal-data', 'a date of birth', (resume) => resume.sections[4]!.blocks.push(createTextBlock('Data di nascita: 1 maggio 1990'))],
  ])('points out %s for %s', (id, _, change) => {
    const resume = completeResume()
    change(resume)
    expect(failing(resume)).toContain(id)
    expect(score(resume)).toBeLessThan(100)
  })

  it('points at the field to fix', () => {
    const resume = completeResume()
    jobsOf(resume)[1]!.date = ''
    const { checks } = scoreReadiness(resume, today)
    expect(checks.find(({ id }) => id === 'job-dates')).toMatchObject({ earned: 0.5, field: fieldIds.block(jobsOf(resume)[1]!.id, 'date') })
  })

  it('leaves hidden sections out, like the PDF', () => {
    const resume = completeResume()
    resume.sections[2]!.hidden = true
    expect(failing(resume)).toEqual(['education'])
  })

  it('asks to rename a section that holds jobs under an unknown heading', () => {
    const resume = completeResume()
    resume.sections[1]!.title = 'My journey'
    const [first] = toImprove(scoreReadiness(resume, today))
    expect(first?.check).toMatchObject({ fix: 'Rename “My journey” to Experience', field: fieldIds.section(resume.sections[1]!.id) })
  })

  it('reads headings and dates in other languages', () => {
    const resume = completeResume()
    for (const [index, title] of ['Profilo', 'Esperienza', 'Formazione', 'Competenze', 'Certificazioni', 'Lingue'].entries()) resume.sections[index]!.title = title
    jobsOf(resume)[0]!.date = 'Marzo 2021 – oggi'
    expect(score(resume)).toBe(100)
  })

  it('gives a student credit for dated projects, and says what is missing once', () => {
    const resume = completeResume()
    resume.sections[1] = createSection('Projects', [createEntry({ title: 'Weather app', subtitle: 'University project', date: 'Mar 2025 – Jun 2025' }, ['Built with React and TypeScript, tested with Playwright.'])])
    expect(failing(resume)).toContain('experience')
    expect(score(resume)).toBeGreaterThan(85)

    resume.sections.splice(1, 1)
    const improvements = toImprove(scoreReadiness(resume, today))
    expect(improvements[0]?.check.id).toBe('experience')
    expect(improvements[0]?.points).toBeGreaterThan(35)
    expect(improvements.map(({ check }) => check.id)).not.toContain('job-dates')
  })

  it('needs skills, and some of them at work', () => {
    const resume = completeResume()
    resume.sections[3]!.blocks = [createTagsBlock('', ['Cobol', 'Fortran'])]
    expect(failing(resume)).toEqual(expect.arrayContaining(['skills-count', 'skills-used']))
  })
})
