/**
 * Text and values as LaTeX source. Everything a person types goes through
 * escapeTex, so no input can run a command: TeX's special characters become
 * the commands that print them, and line breaks become \newline.
 */

/** Marks where a long word may break across lines; becomes \allowbreak (see breakLongWords). */
export const BREAK = ''

const SPECIAL: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '%': '\\%',
  _: '\\_',
  '^': '\\textasciicircum{}',
  '~': '\\textasciitilde{}',
  ' ': '~',
  '\n': '\\newline{}',
  [BREAK]: '\\allowbreak{}',
}

/** The text as LaTeX that prints it exactly. Control characters, which print nothing, are dropped. */
export function escapeTex(text: string): string {
  let result = ''
  for (const char of text.replace(/\r\n?/g, '\n')) {
    const special = SPECIAL[char]
    if (special) result += special
    else if (char === '\t') result += ' '
    else if (!/[\p{Cc}\p{Co}]/u.test(char)) result += char
  }
  return result
}

/** Words longer than this may break after a slash, dot or other separator: web addresses, mostly. */
const LONG_WORD = 24

/**
 * Lines break at spaces only, never with a hyphen. A web address or email
 * longer than a line could then run into the margin, so long words also may
 * break after their separators.
 */
export function breakLongWords(text: string): string {
  return text
    .replaceAll(BREAK, '')
    .replace(new RegExp(`\\S{${LONG_WORD + 1},}`, 'gu'), (word) => word.replace(/([/.\-_?&=@])(?=\S)/g, `$1${BREAK}`))
}

/** A PDF hex string: ASCII as is, any other text as UTF-16 with a byte order mark (ISO 32000-1, 7.9.2.2). */
export function pdfString(text: string): string {
  const ascii = /^[\x20-\x7e]*$/.test(text)
  let hex = ascii ? '' : 'FEFF'
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    hex += code.toString(16).toUpperCase().padStart(ascii ? 2 : 4, '0')
  }
  return `<${hex}>`
}

/** A link target as a PDF string: characters outside ASCII are percent-encoded, as URIs require. */
export function pdfUri(href: string): string {
  return pdfString(href.replace(/[^\x21-\x7e]/gu, (char) => encodeURIComponent(char)))
}

/** A length in PDF points (TeX's bp), rounded to what can be seen. */
export function bp(value: number): string {
  return `${Math.round(value * 1000) / 1000}bp`
}

/** A hex color such as "#3F5B45" as the rgb values \definecolor takes. */
export function rgb(hex: string): string {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return [16, 8, 0].map((shift) => Math.round((((value >> shift) & 0xff) / 255) * 1000) / 1000).join(',')
}
