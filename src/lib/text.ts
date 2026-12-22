/** Splits on commas, semicolons and bullet-like separators, but not inside parentheses. */
export function splitList(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(' || char === '[') depth += 1
    if (char === ')' || char === ']') depth = Math.max(0, depth - 1)
    if (depth === 0 && /[,;|•·⋅∙◦▪]/.test(char)) {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
  }
  parts.push(current)
  return parts.map((part) => part.trim().replace(/\.$/, '')).filter(Boolean)
}

/** Ligatures, as copied from PDFs that draw "fi" as one character. */
const LIGATURES = /[\uFB00-\uFB06]/g
/** Spaces of every width, no-break ones included, and tabs. */
const SPACES = /[\t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g
const LINE_SEPARATORS = /\r\n?|[\u2028\u2029]/g
/** Control characters (line breaks aside), soft hyphens, zero-width characters, text direction marks. */
// oxlint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g

/**
 * Text with the characters a keyboard types. What is copied from web pages,
 * Word or a chat brings look-alikes along: no-break spaces and hyphens,
 * zero-width characters, ligatures. They look the same or don't show at all,
 * yet hiring software that searches for "back-office" doesn't find it when
 * the hyphen is another character, and most fonts don't have them.
 */
export function plainCharacters(text: string): string {
  return text
    .normalize('NFC')
    .replace(LINE_SEPARATORS, '\n')
    .replace(SPACES, ' ')
    .replace(INVISIBLE, '')
    .replace(LIGATURES, (ligature) => ligature.normalize('NFKC'))
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/\u2012/g, '\u2013')
    .replace(/\u2015/g, '\u2014')
}
