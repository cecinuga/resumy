import { describe, expect, it } from 'vitest'
import { plainCharacters } from './text'

describe('plainCharacters', () => {
  it.each([
    ['no-break and narrow spaces', 'Mar\u00a02021\u202f–\u2009Present', 'Mar 2021 – Present'],
    ['tabs', 'Python\tGo', 'Python Go'],
    ['no-break hyphens', 'back\u2011office, front\u2010end', 'back-office, front-end'],
    ['soft hyphens', 'co\u00adoperation', 'cooperation'],
    ['zero-width characters', 'Kuber\u200bnetes\ufeff\u2060', 'Kubernetes'],
    ['text direction marks', '\u202aGitHub\u202c\u200e', 'GitHub'],
    ['ligatures', '\ufb01ntech work\ufb02ow, e\ufb03cient', 'fintech workflow, efficient'],
    ['accents typed as separate characters', 'Niccolo\u0300 e\u0301t', 'Niccolò ét'],
    ['rare dashes', '2019\u20122021 \u2015 Remote', '2019–2021 — Remote'],
  ])('replaces %s', (_, pasted, plain) => {
    expect(plainCharacters(pasted)).toBe(plain)
  })

  it('keeps line breaks, and everything a person would type', () => {
    const text = 'C++, C# & .NET – “Città” it’s 38% @ €50.000…\nŁukasz Żółć, Олена, Γιώργος, Nguyễn, m², 王伟 🚀'
    expect(plainCharacters(text)).toBe(text)
    expect(plainCharacters('one\r\ntwo\u2028three')).toBe('one\ntwo\nthree')
  })
})
