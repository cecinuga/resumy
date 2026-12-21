import { normalizeHeading } from './headings'
import { degreeScore, namesOrganization, roleScore } from './lexicon'
import { isKnownPlace, isStateOrCountry } from './places'

/** Text patterns used to recognise the parts of a resume. */

const MONTHS = [
  // English
  'jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?',
  'sep(?:t(?:ember)?)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?',
  // Italian
  'gen(?:naio)?', 'febbraio', 'marzo', 'aprile', 'mag(?:gio)?', 'giu(?:gno)?', 'lug(?:lio)?', 'ago(?:sto)?',
  'set(?:tembre)?', 'ott(?:obre)?', 'novembre', 'dic(?:embre)?',
  // Spanish, French, German
  'ene(?:ro)?', 'febrero', 'abr(?:il)?', 'mayo', 'junio', 'julio', 'septiembre', 'octubre', 'noviembre',
  'diciembre', 'janv(?:ier)?', 'f[ée]vr?(?:ier)?', 'mars', 'avr(?:il)?', 'mai', 'juin', 'juil(?:let)?',
  'ao[uû]t', 'd[ée]c(?:embre)?', 'j[äa]n(?:ner|uar)?', 'februar', 'm[äa]rz', 'juni', 'juli', 'okt(?:ober)?',
  'dez(?:ember)?', 'genn', 'sett', 'sept(?:embre)?', 'octobre', 'novembre', 'd[ée]cembre', 'agosto',
].join('|')

const YEAR = '(?:19|20)\\d{2}'
/** "Jan '20" */
const SHORT_YEAR = "['’]\\d{2}"
const SEASON = '(?:spring|summer|fall|autumn|winter|primavera|estate|autunno|inverno|q[1-4])'
const DATE =
  `(?:(?:\\d{1,2}(?:st|nd|rd|th|[.°])?\\s+)?(?:${MONTHS})\\.?,?\\s*(?:de\\s+)?(?:${YEAR}|${SHORT_YEAR})|(?:\\d{1,2}\\s*[/.-]\\s*){1,2}${YEAR}|` +
  `${YEAR}\\s*[/.-]\\s*(?:0[1-9]|1[0-2])(?:\\s*[/.-]\\s*\\d{1,2})?(?!\\d)|${SEASON}\\s+${YEAR}|${YEAR})`
const PRESENT =
  "(?:(?:to\\s+)?present|pr[ée]sent|current(?:ly)?|now|today|ongoing|oggi|ad oggi|presente|attuale|attualmente|in corso|la actualidad|actualidad|actual(?:mente)?|" +
  "(?:a\\s+)?hoy|aujourd['’]hui|(?:[àa]\\s+)?ce jour|actuellement|en cours|(?:bis\\s+)?heute|derzeit|jetzt|laufend)"
const SEPARATOR = '(?:\\s*[-–—~→]+\\s*|\\s+(?:to|until|till|a|ad|al|fino a|fino ad|hasta|à|au|bis)\\s+)'
const NOT_WORD_BEFORE = '(?<![\\p{L}\\d])'
const NOT_WORD_AFTER = '(?![\\p{L}\\d])'
const FROM = '(?:from|since|dal?|desde|de|du|von|depuis|seit)'

/**
 * "Jan 2020 – Present", "03/2018 - 06/2020", "2015 to 2017", "Gen 2021 – Oggi",
 * "Jan – Mar 2020", "2019-20", "Since 2021", "2021 –".
 */
export const DATE_RANGE = new RegExp(
  `${NOT_WORD_BEFORE}(?:` +
    `(?:${FROM}\\s+)?(?:${DATE}|(?:${MONTHS})\\.?)${SEPARATOR}(?:${DATE}|${PRESENT})${NOT_WORD_AFTER}` +
    `|${YEAR}\\s*[-–/]\\s*\\d{2}(?![\\p{L}\\d/.-])` +
    `|(?:since|dal|desde|depuis|seit)\\s+${DATE}${NOT_WORD_AFTER}` +
    `|${DATE}\\s*[-–—]\\s*$)`,
  'iu',
)

/** A text that is only a date: "2017", "June 2017", "Since 2019". */
export const SINGLE_DATE = new RegExp(`^(?:(?:since|dal|da|desde|depuis|seit)\\s+)?(?:${DATE}|${PRESENT})$`, 'iu')

/** A date at the end of a text, after a separator: "Google Ads Certification, March 2022". */
const TRAILING_DATE = new RegExp(`(?:^|[\\s,;|·•(–—-])(${DATE})\\s*\\)?$`, 'iu')

const DATE_PART = new RegExp(`^(?:(?:${MONTHS})\\.?|${YEAR}|${SHORT_YEAR}|${PRESENT}|\\d{1,2}|to|al?|[-–—/.,\\s()[\\]])+$`, 'iu')

/** A piece of a date cut by a narrow column: "Jul 2016–Feb", "2020", "Mar". */
export function isDatePart(text: string): boolean {
  return /\p{L}{3}|\d{4}/u.test(text) && DATE_PART.test(text.trim())
}

/** How long a job lasted, as LinkedIn adds after the dates: "(6 years 10 months)", "· 3 yrs 2 mos". */
export const DURATION =
  /[(·•|,\s]*\b\d{1,2}\+?\s*(?:years?|yrs?|months?|mos?|anni|anno|mes[ei]|años?|meses|ans?|mois|jahre?|monate?)\b\.?(?:[\s,]*(?:and|e|y|et|und)?\s*\d{1,2}\s*(?:months?|mos?|mes[ei]|meses|mois|monate?)\b\.?)?\s*\)?/iu

export function findDateRange(text: string): string | null {
  return DATE_RANGE.exec(text)?.[0].trim() ?? null
}

export function findTrailingDate(text: string): string | null {
  return TRAILING_DATE.exec(text)?.[1]?.trim() ?? null
}

export function hasDate(text: string): boolean {
  return DATE_RANGE.test(text) || SINGLE_DATE.test(text.trim())
}

/** Bullet markers, including private-use glyphs from symbol fonts (Wingdings, Symbol). */
export const BULLET = /^(?:[•●○◦▪▫■□‣⁃∙⋅·►▸▹▶➢➤➔→✓✔❖◆◇♦\uE000-\uF8FF]\s*|[-–—*+]\s+|\d{1,2}[.)]\s+)/u

export function isBullet(text: string): boolean {
  return BULLET.test(text)
}

export function stripBullet(text: string): string {
  return text.replace(BULLET, '').trim()
}

/**
 * An e-mail address. The local part only starts where a run of its
 * characters starts, so a long run without "@" is scanned once, not once
 * per character.
 */
export const EMAIL = /(?<![\p{L}\d._%+-])[\p{L}\d._%+-]+@[\p{L}\d.-]+\.\p{L}{2,}/u

const TLDS =
  'com|net|org|io|dev|me|app|ai|co|info|eu|it|de|fr|es|uk|ch|nl|be|at|pt|pl|se|no|dk|fi|ie|us|ca|au|in|br|tech|site|online|xyz|page|blog|design|studio|codes|cloud|link|bio|ly'

/** Websites and profiles; e-mail domains are excluded. Global: use with match/replace only. */
export const URL_PATTERN = new RegExp(
  `(?<![@\\p{L}\\d.-])(?:https?:\\/\\/)?(?:www\\.)?[\\p{L}\\d-]+(?:\\.[\\p{L}\\d-]+)*\\.(?:${TLDS})(?![\\p{L}\\d-])(?:\\/[^\\s|,;]*)?`,
  'giu',
)

/** With or without a prefix: "+39 340…", "(+39) 340…", "0039 340…", "(555) 123-4567". */
const PHONE = /(?:\(?\+\s?\d{1,3}\)?[\s.-]*)?\(?\d[\d\s()./-]{5,}\d/

/** A phone number: 7 to 15 digits, not a year range. */
export function findPhone(text: string): string | null {
  const match = PHONE.exec(text)?.[0]
  if (!match) return null
  const digits = match.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15 || DATE_RANGE.test(match)) return null
  return match.trim()
}

/** An e-mail address, a phone number or a web address on its own line. */
export function isContactDetail(text: string): boolean {
  return EMAIL.test(text) || (findPhone(text) !== null && !hasDate(text)) || (wordCount(text) <= 3 && (text.match(URL_PATTERN)?.length ?? 0) > 0)
}

const REMOTE = /^(?:remote|hybrid|on-?site|fully remote|da remoto|in remoto|smart working|remoto|t[ée]l[ée]travail|homeoffice|home office)$/iu
const PLACE = "[\\p{Lu}][\\p{L}'’.-]*(?:\\s+[\\p{L}'’.-]+){0,3}"
const CITY_REGION = new RegExp(`^${PLACE}\\s*,\\s*${PLACE}(?:\\s*,\\s*${PLACE})?$`, 'u')
const CITY_PROVINCE = new RegExp(`^${PLACE}\\s*\\(\\s*\\p{Lu}{2,3}\\s*\\)$`, 'u')

/** "Milan, Italy", "Austin, TX", "Roma (RM)", "Remote", or the name of a well-known place. */
export function isLocation(text: string): boolean {
  const value = text.trim()
  if (REMOTE.test(value) || isKnownPlace(value) || CITY_PROVINCE.test(value)) return true
  if (!CITY_REGION.test(value) || roleScore(value) > 0 || namesOrganization(value)) return false
  const parts = value.split(/\s*,\s*/)
  // "Acme, Milan" is a company, "Kingston, RI" is a town nobody has to know.
  return isKnownPlace(parts[0]!) || (parts.length === 2 && isStateOrCountry(parts[1]!))
}

const PLACE_NAME = new RegExp(`^${PLACE}$`, 'u')
const EMPLOYMENT_TYPE =
  /\b(?:full[- ]?time|part[- ]?time|freelance|contract|contractor|internship|temporary|permanent|stage|tirocinio|tempo (?:pieno|parziale|determinato|indeterminato))\b/i

export function isEmploymentType(text: string): boolean {
  return EMPLOYMENT_TYPE.test(text) && wordCount(text) <= 3
}

/**
 * A place, also when it is a city nobody has heard of. On its own a
 * capitalized word could be anything, so this is only for the spots where
 * layouts put places: next to dates, right-aligned, or among contact details.
 */
export function isPlaceName(text: string): boolean {
  const value = text.trim()
  if (isLocation(value)) return true
  return (
    (PLACE_NAME.test(value) || CITY_REGION.test(value)) &&
    !/\d/.test(value) &&
    roleScore(value) <= 0 &&
    degreeScore(value) <= 0 &&
    !namesOrganization(value) &&
    !EMPLOYMENT_TYPE.test(value)
  )
}

/** Takes the place off the end of "Acme, Milan" or "Acme, Austin, TX". */
export function peelPlace(text: string): { rest: string; place: string } | null {
  const tokens = text.split(/\s*,\s*/)
  const [last = '', city = ''] = [tokens.at(-1), tokens.at(-2)]
  if (tokens.length >= 3 && isStateOrCountry(last) && isPlaceName(city)) {
    return { rest: tokens.slice(0, -2).join(', '), place: `${city}, ${last}` }
  }
  if (tokens.length >= 2 && (isKnownPlace(last) || isLocation(last))) return { rest: tokens.slice(0, -1).join(', '), place: last }
  // "Ayuntamiento de Murcia, Murcia": the name already says where it is.
  const namesPlace = tokens.length === 2 && PLACE_NAME.test(last) && normalizeHeading(tokens[0]!).split(' ').includes(normalizeHeading(last))
  if (namesPlace) return { rest: tokens[0]!, place: last }
  // "Acme (Milan)"
  const inside = /^(.{2,}?)\s*\(([^()]+)\)$/u.exec(text)
  return inside && (isKnownPlace(inside[2]!) || (inside[2]!.includes(',') && isLocation(inside[2]!))) ? { rest: inside[1]!, place: inside[2]! } : null
}

export function isUpperCase(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, '')
  return letters.length >= 2 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

/** "WORK EXPERIENCE" -> "Work experience"; mixed case is kept as written. */
export function toSentenceCase(text: string): string {
  if (!isUpperCase(text)) return text
  const lower = text.toLocaleLowerCase()
  return lower.charAt(0).toLocaleUpperCase() + lower.slice(1)
}

/** "JANE DOE" -> "Jane Doe"; mixed case is kept as written. */
export function toNameCase(text: string): string {
  if (!isUpperCase(text)) return text
  return text.toLocaleLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase())
}
