// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SAMPLE_JOB_AD } from '../../test/sampleJobAd'
import { sampleResume } from '../../test/sampleResume'
import { createItem } from '../resume/model/factories'
import type { Resume, TagsBlock } from '../resume/model/types'
import { readJobAd } from './jobAd'
import { matchJob } from './jobMatch'

const today = new Date(2026, 11, 21)
const match = (resume: Resume, text = SAMPLE_JOB_AD, title = '') => matchJob(resume, readJobAd({ title, text }), today)
const criterion = (result: ReturnType<typeof match>, id: string) => result?.criteria.find((one) => one.id === id)

describe('matchJob', () => {
  it('finds what the resume covers and what it lacks, required skills first', () => {
    const result = match(sampleResume())!
    expect(result.found.map(({ label }) => label)).toEqual(expect.arrayContaining(['React', 'TypeScript', 'JavaScript', 'HTML', 'CSS']))
    const missing = result.missing.map(({ label }) => label)
    expect(missing).toEqual(expect.arrayContaining(['GraphQL', 'REST API', 'Figma', 'CI/CD']))
    expect(missing.indexOf('GraphQL')).toBeLessThan(missing.indexOf('CI/CD'))
    expect(criterion(result, 'title')?.met).toBe(1)
    expect(criterion(result, 'years')).toMatchObject({ met: 1, detail: '10 years, 5 asked' })
    expect(criterion(result, 'degree')?.met).toBe(1)
    expect(criterion(result, 'languages')?.met).toBe(1)
  })

  it('goes up when a missing skill is added, more for a required one', () => {
    const withSkill = (label: string) => {
      const resume = sampleResume()
      ;(resume.sections[3]!.blocks[0] as TagsBlock).items.push(createItem(label))
      return match(resume)!.score
    }
    const base = match(sampleResume())!.score
    expect(withSkill('CI/CD')).toBeGreaterThan(base)
    expect(withSkill('GraphQL')).toBeGreaterThan(withSkill('CI/CD'))
  })

  it('accepts the other names of a skill, in other languages too', () => {
    const resume = sampleResume()
    ;(resume.sections[3]!.blocks[1] as TagsBlock).items.push(createItem('K8s'), createItem('Gestione progetti'))
    expect(match(resume, 'Requirements\n- Kubernetes\n- Project management')!.score).toBe(100)
  })

  it('shares the weights among the criteria the ad has', () => {
    const result = match(sampleResume(), 'Requirements\n- React\n- 20 euro lunch vouchers')!
    expect(result.criteria).toEqual([{ id: 'skills', weight: 100, met: 1, detail: '1 of 1 found' }])
    expect(result.score).toBe(100)
  })

  it('compares titles by the words that say what the job is', () => {
    const met = (title: string) => criterion(match(sampleResume(), 'Requirements\n- React', title), 'title')?.met
    expect(met('Frontend Developer (m/f/d) - Milan')).toBe(1)
    expect(met('Junior Frontend Engineer')).toBe(1)
    expect(met('Backend Engineer')).toBe(0.5)
    expect(met('Head Chef')).toBe(0)
  })

  it('ignores what is hidden from the resume', () => {
    const resume = sampleResume()
    resume.sections[3]!.hidden = true
    expect(match(resume)!.score).toBeLessThan(match(sampleResume())!.score)
  })

  it('has no score for a text that asks for nothing', () => {
    expect(match(sampleResume(), 'Hello there, how are you?')).toBeNull()
  })
})
