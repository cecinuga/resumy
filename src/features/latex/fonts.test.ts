import { describe, expect, it } from 'vitest'
import { getResumeFont } from '../resume/design/fonts'
import { declareFonts, fontFiles, scriptRuns, texFontPath } from './fonts'

const inter = getResumeFont('inter')

describe('scriptRuns', () => {
  it('sets each character in the file that has it', () => {
    expect(scriptRuns(inter, 'Олена Шевченко, Łódź')).toEqual([
      { subset: 'cyrillic', text: 'Олена' },
      { subset: 'latin', text: ' ' },
      { subset: 'cyrillic', text: 'Шевченко' },
      { subset: 'latin', text: ', ' },
      { subset: 'latin-ext', text: 'Ł' },
      { subset: 'latin', text: 'ód' },
      { subset: 'latin-ext', text: 'ź' },
    ])
  })

  it('leaves characters no file has in the Latin run', () => {
    expect(scriptRuns(inter, 'Wang 王')).toEqual([{ subset: 'latin', text: 'Wang 王' }])
  })
})

describe('font files', () => {
  it('lists every face of the scripts used', () => {
    const files = fontFiles(inter, ['latin', 'greek'])
    expect(files.map((file) => file.fileName)).toEqual([
      'inter-latin-400-normal.woff',
      'inter-latin-400-italic.woff',
      'inter-latin-700-normal.woff',
      'inter-latin-700-italic.woff',
      'inter-greek-400-normal.woff',
      'inter-greek-400-italic.woff',
      'inter-greek-700-normal.woff',
      'inter-greek-700-italic.woff',
    ])
    expect(texFontPath(files[0]!)).toBe('fonts/inter-latin-400-normal.ttf')
  })

  it('declares them without ligatures, one family per script', () => {
    const declarations = declareFonts(inter, ['latin', 'cyrillic'])
    expect(declarations).toContain('\\DeclareFontShape{TU}{resumy}{b}{it}{<-> "[fonts/inter-latin-700-italic.ttf]:-liga;-clig"}{}')
    expect(declarations).toContain('\\DeclareFontShape{TU}{resumy-cyrillic}{bx}{n}{<->ssub * resumy-cyrillic/b/n}{}')
  })
})
