import { describe, expect, it } from 'vitest'
import { BREAK, bp, breakLongWords, escapeTex, pdfString, pdfUri, rgb } from './escape'

describe('escapeTex', () => {
  it('turns every special character into the command that prints it', () => {
    expect(escapeTex(String.raw`\ { } $ & # % _ ^ ~`)).toBe(
      String.raw`\textbackslash{} \{ \} \$ \& \# \% \_ \textasciicircum{} \textasciitilde{}`,
    )
  })

  it('leaves no way to run a command', () => {
    const escaped = escapeTex(String.raw`\input{/etc/passwd} \write18{rm -rf /} ^^5cinput`)
    // Every backslash left is one escapeTex wrote, followed by a command it chose.
    expect(escaped.match(/\\[a-z]+|\\./gi)).toEqual(expect.arrayContaining(['\\textbackslash', '\\{', '\\}']))
    expect(escaped).not.toMatch(/\\(?:input|write)/)
    expect(escaped).not.toContain('^^')
  })

  it('keeps line breaks and non-breaking spaces, and drops control characters', () => {
    expect(escapeTex('one\r\ntwo\nthree')).toBe('one\\newline{}two\\newline{}three')
    expect(escapeTex('a b\tc\u0007d')).toBe('a~b cd')
  })

  it('prints any other text as it is', () => {
    expect(escapeTex('Łukasz – “quoted” -- 100 <b> | «ok»')).toBe('Łukasz – “quoted” -- 100 <b> | «ok»')
  })
})

describe('breakLongWords', () => {
  it('lets long addresses break after their separators, and leaves words alone', () => {
    expect(breakLongWords('see https://example.com/a/b?c=d')).toBe(`see https:/${BREAK}/${BREAK}example.${BREAK}com/${BREAK}a/${BREAK}b?${BREAK}c=${BREAK}d`)
    expect(breakLongWords('github.com/giulia and well-known words')).toBe('github.com/giulia and well-known words')
  })

  it("doesn't let typed text pass for a break", () => {
    expect(escapeTex(breakLongWords(`a${BREAK}b`))).toBe('ab')
  })
})

describe('PDF values', () => {
  it('writes strings as hex, Unicode with a byte order mark', () => {
    expect(pdfString('en')).toBe('<656E>')
    expect(pdfString('Jo – Ré')).toBe('<FEFF004A006F002020130020005200E9>')
  })

  it('percent-encodes link targets outside ASCII', () => {
    expect(pdfUri('https://example.com/ü')).toBe(pdfString('https://example.com/%C3%BC'))
  })

  it('formats lengths and colors', () => {
    expect(bp(10.62649)).toBe('10.626bp')
    expect(rgb('#3F5B45')).toBe('0.247,0.357,0.271')
  })
})
