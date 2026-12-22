import { describe, expect, it } from 'vitest'
import { matchHeading } from './headings'

describe('matchHeading', () => {
  it.each([
    ['WORK EXPERIENCE', 'experience'],
    ['Professional Experience & Projects', 'experience'],
    ['Top Skills', 'skills'],
    ['Core Technical Skills', 'skills'],
    ['Competenze principali', 'skills'],
    ['Berufserfahrung', 'experience'],
    ['Formación académica', 'education'],
    ['Langues', 'languages'],
  ])('recognises %j', (text, kind) => {
    expect(matchHeading(text)).toBe(kind)
  })

  it.each(['Software Engineer', 'Skills in', 'Led the education team', 'University of Washington'])('ignores %j', (text) => {
    expect(matchHeading(text)).toBeNull()
  })
})
