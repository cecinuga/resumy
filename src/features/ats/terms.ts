/**
 * Finding a skill in a text the way a recruiter's search box does: whole
 * words, ignoring case, accents and the many ways to join words ("CI/CD",
 * "ci cd", "front-end"). Meaning is not guessed: the other names of a skill
 * are listed in skills.ts.
 */

export interface SearchText {
  /** Lowercase, no accents, words joined by single spaces. */
  folded: string
  /** The text with its capitals and slashes, for names that are also everyday words. */
  cased: string
}

/** Where a name was found: start and end positions in the folded text. */
export type Span = readonly [start: number, end: number]

function simplify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[_\u00ad\u2010-\u2015-]+/g, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n')
}

export function fold(text: string): string {
  return simplify(text.replace(/\//g, ' ')).toLowerCase()
}

export function searchable(text: string): SearchText {
  return { folded: fold(text), cased: simplify(text) }
}

const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char)

/** "C" is not found in "C++" or "C#", nor "R" in "R&D". */
const continuesWord = (char: string | undefined) => isWordChar(char) || (char !== undefined && /[+#&]/.test(char))

/** The next place a whole word (or phrase) is found, plural "s" allowed. */
function findWhole(text: string, term: string, from = 0): Span | null {
  if (!term) return null
  for (let index = text.indexOf(term, from); index !== -1; index = text.indexOf(term, index + 1)) {
    const before = text[index - 1]
    // Not for ".NET": it starts with its own boundary.
    if (isWordChar(term[0]) && (isWordChar(before) || before === '&')) continue
    const end = index + term.length
    if (!continuesWord(text[end])) return [index, end]
    if (text[end] === 's' && !continuesWord(text[end + 1])) return [index, end + 1]
  }
  return null
}

function findAll(text: string, term: string): Span[] {
  const spans: Span[] = []
  for (let span = findWhole(text, term); span; span = findWhole(text, term, span[1])) spans.push(span)
  return spans
}

/** Words that introduce or follow the name of a tool: "experience with Go", "advanced Excel", "R programming". */
const CUE_BEFORE =
  /(?:^|[^\p{L}])(?:in|with|using|of|and|or|e|ed|o|y|und|oder|mit|et|ou|con|di|su|avec|de|en|microsoft|ms|advanced|like|as|know|knows|knowledge)\s$/iu
const CUE_AFTER = /^\s(?:and|or|e|ed|o|y|und|oder|et|ou|programming|developers?|engineers?|skills?|language)(?!\p{L})/iu
const LISTED_BEFORE = /[,;:(|•·/]\s?$/
const LISTED_AFTER = /^\s?(?:[,;:)|•·/\n]|\.(?:\s|$)|$)/

/**
 * Whether a name that is also an everyday word ("Go", "Excel", "R") is used
 * as a name: with its exact capitals, in a list or next to a word that
 * introduces a tool. "Go above and beyond" is not about Go.
 */
function isUsedAsName(text: string, term: string): boolean {
  return findAll(text, term).some(([start, end]) => {
    const before = text.slice(Math.max(0, start - 14), start)
    const after = text.slice(end, end + 14)
    return LISTED_BEFORE.test(before) || LISTED_AFTER.test(after) || CUE_BEFORE.test(before) || CUE_AFTER.test(after)
  })
}

/** Everywhere a name appears. A leading "=" marks a name that is also an everyday word. */
export function findTerm(text: SearchText, term: string): Span[] {
  if (term.startsWith('=')) {
    const name = term.slice(1)
    return isUsedAsName(text.cased, simplify(name)) ? findAll(text.folded, fold(name)) : []
  }
  const folded = fold(term)
  const spans = findAll(text.folded, folded)
  // The text may use the singular of a plural name: "microservice" for "microservices".
  return spans.length || !/\p{L}{4,}s$/u.test(folded) ? spans : findAll(text.folded, folded.slice(0, -1))
}

export function hasTerm(text: SearchText, term: string): boolean {
  return findTerm(text, term).length > 0
}
