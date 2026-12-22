// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SKILL_LIST } from './skills'
import { hasTerm, searchable } from './terms'

const has = (text: string, term: string) => hasTerm(searchable(text), term)

describe('hasTerm', () => {
  it('finds whole words, ignoring case, accents and how words are joined', () => {
    expect(has('Built APIs with node.js and docker.', 'Docker')).toBe(true)
    expect(has('CI / CD pipelines', 'CI/CD')).toBe(true)
    expect(has('ci-cd pipelines', 'CI/CD')).toBe(true)
    expect(has('Contabilita generale', 'contabilità')).toBe(true)
    expect(has('ASP.NET and .NET Core', '.NET')).toBe(true)
    expect(has('I know JavaScript', 'Java')).toBe(false)
    expect(has('Dockerized apps', 'Docker')).toBe(false)
  })

  it('tells C, C++ and C# apart, and R from R&D', () => {
    expect(has('C++, C#', 'C++')).toBe(true)
    expect(has('C++, C#', '=C')).toBe(false)
    expect(has('C, C++', '=C')).toBe(true)
    expect(has('Worked in R&D', '=R')).toBe(false)
    expect(has('Statistics with R', '=R')).toBe(true)
  })

  it('accepts plural and singular', () => {
    expect(has('Designed REST APIs', 'REST API')).toBe(true)
    expect(has('Split it into a microservice', 'Microservices')).toBe(true)
  })

  it('counts everyday words only when they are used as a name', () => {
    expect(has('Go above and beyond for our customers', '=Go')).toBe(false)
    expect(has('Backend services in Go', '=Go')).toBe(true)
    expect(has('Go/Python', '=Go')).toBe(true)
    expect(has('You excel in a fast-paced environment', '=Excel')).toBe(false)
    expect(has('Excel at multitasking', '=Excel')).toBe(false)
    expect(has('Advanced Excel skills', '=Excel')).toBe(true)
    expect(has('SQL\nR\nExcel', '=Excel')).toBe(true)
    expect(has('For the rest of the team', '=REST')).toBe(false)
    expect(has('È stata una sfida', '=Stata')).toBe(false)
  })
})

describe('skill list', () => {
  it('names each skill once', () => {
    const labels = SKILL_LIST.map(({ label }) => label.toLowerCase())
    expect(labels.filter((label, index) => labels.indexOf(label) !== index)).toEqual([])
  })

  it('has no empty names', () => {
    expect(SKILL_LIST.flatMap(({ names }) => names).filter((name) => !name.replace('=', '').trim())).toEqual([])
  })
})
