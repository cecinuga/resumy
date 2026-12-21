import { createItem } from '../resume/model/factories'
import type { Basics } from '../resume/model/types'
import { joinLines } from './flow'
import { matchFieldLabel } from './fieldLabels'
import { matchHeading, normalizeHeading } from './headings'
import { roleScore } from './lexicon'
import { EMAIL, findPhone, isLocation, isPlaceName, peelPlace, toNameCase, URL_PATTERN, wordCount } from './patterns'
import type { TextLine, TextRun } from './textLines'

const DOCUMENT_TITLE =
  /^(?:(?:my\s+)?(?:curriculum(?:\s+vit(?:ae|æ))?|vit(?:ae|æ)|curr[ií]culum(?:\s+v[ií]tae)?|resume|résumé|cv)(?:\s+europass)?|europass(?:\s+(?:cv|curriculum vitae))?|formato europeo.*|european format.*|lebenslauf|hoja de vida)$/i
const NAME_SEPARATOR = /\s*,\s*|\s+[-–—|]\s+/

type ContactField = 'name' | 'surname' | 'headline' | 'email' | 'phone' | 'location' | 'linkedin' | 'github' | 'website' | 'other'

const CONTACT_LABELS: Record<ContactField, readonly string[]> = {
  name: ['name', 'full name', 'nome', 'nome e cognome', 'cognome e nome', 'nome cognome', 'first name', 'nombre', 'nombre y apellidos', 'nom', 'vorname', 'first name s surname s', 'nome cognome i', 'nombre s apellido s', 'nachname n vorname n', 'nom s prenom s', 'vor und nachname', 'nachname vorname'],
  surname: ['surname', 'last name', 'cognome', 'apellidos', 'nachname'],
  headline: ['job applied for', 'desired employment', 'occupazione desiderata', 'occupazione desiderata settore professionale', 'position', 'posizione', 'preferred job', 'job title', 'professione', 'posizione ricercata', 'personal statement'],
  email: ['e mail', 'email', 'mail', 'email address', 'e mail address', 'indirizzo e mail', 'indirizzo email', 'correo', 'correo electronico', 'courriel', 'posta elettronica'],
  phone: [
    'phone', 'phone number', 'tel', 'telephone', 'telefono', 'numero di telefono', 'mobile', 'mob', 'mobile phone', 'cell', 'cellulare', 'cel', 'cellphone', 'movil', 'telefon', 'telephone portable',
    'portable', 'handy', 'cellulare personale', 'recapito telefonico', 'tel cell', 'telefono cellulare',
  ],
  location: ['address', 'home address', 'indirizzo', 'location', 'citta', 'city', 'residenza', 'residence', 'residente a', 'domicilio', 'based in', 'direccion', 'adresse', 'anschrift', 'wohnort', 'luogo'],
  linkedin: ['linkedin', 'profilo linkedin', 'linkedin profile'],
  github: ['github', 'gitlab'],
  website: ['website', 'web', 'site', 'sito', 'sito web', 'sito internet', 'portfolio', 'blog', 'homepage', 'pagina web', 'webseite', 'site web'],
  other: [
    'date of birth', 'born', 'birth date', 'birthday', 'data di nascita', 'luogo e data di nascita', 'data e luogo di nascita', 'nato il', 'nata il', 'luogo di nascita', 'place of birth',
    'nationality', 'nazionalita', 'cittadinanza', 'citizenship', 'gender', 'sesso', 'marital status', 'stato civile', 'driving licence', 'driving license', 'patente', 'patente di guida',
    'codice fiscale', 'fecha de nacimiento', 'nacionalidad', 'date de naissance', 'nationalite', 'geburtsdatum', 'staatsangehorigkeit', 'skype', 'telegram', 'whatsapp', 'fax', 'pec',
  ],
}
const LABEL_INDEX: ReadonlyMap<string, ContactField> = new Map(
  (Object.entries(CONTACT_LABELS) as [ContactField, readonly string[]][]).flatMap(([field, labels]) => labels.map((label) => [label, field] as const)),
)
/** What people add after a value: "(Mobile)", "(LinkedIn)", "(Home)". */
const VALUE_NOTE = /\s*\((?:mobile|home|work|personal|linkedin|portfolio|company|blog|other|abitazione|lavoro|cellulare|personale|casa|m|h|w)\)\s*$/i

export interface Header {
  basics: Basics
  summary: string
  /** Everything else that was printed there, such as a date of birth. */
  details: string[]
}

interface Token {
  text: string
  field: ContactField | null
  line: number
  size: number
}

/** Reads the name, the headline and the contact details from the lines above and around the sections. */
export function parseHeader(lines: readonly TextLine[]): Header {
  const basics: Basics = { name: '', headline: '', email: '', phone: '', location: '', links: [], photo: null }
  const tokens = joinWrapped(lines.flatMap((line, index) => (DOCUMENT_TITLE.test(line.text) ? [] : lineTokens(line, index, basics))))

  readName(lines, tokens, basics)
  const nameAt = tokens.find((token) => token.field === 'name')?.line ?? -1
  const leftovers: Token[] = []
  for (const token of tokens) {
    if (token.field === 'name' || token.field === 'surname') continue
    const label = token.field === 'other'
    const text = label ? token.text : takeContact(token, basics)
    if (!text || VALUE_NOTE.test(` ${text}`)) continue
    // Among contact details, a bare city name is the location: "jane@doe.com · Rome".
    const company = tokens.some((other) => other !== token && other.line === token.line && other.field !== 'name' && isContactToken(other))
    if (!label && !basics.location && (token.field === 'location' || (company && isPlaceName(text)))) basics.location = text
    else leftovers.push({ ...token, text })
  }

  basics.name ||= nameFromEmail(basics.email)
  const headline = pickHeadline(leftovers, nameAt)
  if (headline) {
    const peeled = basics.location ? null : peelLocation(headline.text)
    if (peeled) basics.location = peeled.place
    const text = peeled?.rest ?? headline.text
    basics.headline = isShouted(text) ? toNameCase(text) : text
  }
  const rest = leftovers.filter((token) => token !== headline && token.field !== 'headline')
  const isLong = (token: Token) => token.field !== 'other' && wordCount(lines[token.line]?.text ?? '') >= 6
  // The last line of a paragraph may be short.
  const prose = rest.filter((token, index) => isLong(token) || (token.field === null && index > 0 && isLong(rest[index - 1]!) && token.line === rest[index - 1]!.line + 1 && token.size === rest[index - 1]!.size))
  const summary = joinLines(prose.map((token) => token.text))
  const isSummary = wordCount(summary) >= 12
  const details = rest.filter((token) => !(isSummary && prose.includes(token)) && /\p{L}{3}|\d{4}/u.test(token.text) && !matchHeading(token.text)).map((token) => token.text)
  return { basics, summary: isSummary ? summary : '', details }
}

const isShouted = (text: string) => text === text.toUpperCase() && wordCount(text) > 1

/* ---------- Tokens ---------- */

const SEPARATORS = /\s+[|•·⋅∙◦▪♦■/]\s+|\s*[|•]\s*|\s{2,}/

/** Splits a header line at its gaps, icons and separators, and reads the labels in front of the values. */
function lineTokens(line: TextLine, index: number, basics: Basics): Token[] {
  const tokens: Token[] = []
  let pending: ContactField | null = null
  for (const cell of line.cells) {
    const text = cell.runs.map((run) => readLink(run, basics)).join('')
    for (const part of text.split(SEPARATORS)) {
      const value = part.replace(/[\uE000-\uF8FF]|(?![©®™])\p{Extended_Pictographic}\uFE0F?/gu, '').trim()
      if (!value) continue
      const bare = LABEL_INDEX.get(normalizeHeading(value))
      // A label in a cell of its own, or before its value: "Phone", "Phone: 555 0100".
      if (bare && (cell.gutter || /:\s*$/.test(value) || line.cells.length > 1) && !matchContact(value)) {
        pending = bare
        continue
      }
      const labelled = /^([^:@\d]{1,50}?)\s*(?::|\.(?=\s))\s*(.+)$/u.exec(value)
      const field = labelled ? LABEL_INDEX.get(normalizeHeading(labelled[1]!)) : undefined
      if (field === 'other' || (pending === 'other' && !field)) {
        const label = field ? labelled![1]! : (line.cells[0]?.text ?? '')
        tokens.push({ text: field ? value : `${label.replace(/:\s*$/, '')}: ${value}`, field: 'other', line: index, size: cell.fontSize })
      } else {
        tokens.push({ text: field ? labelled![2]!.trim() : value, field: field ?? pending, line: index, size: cell.fontSize })
      }
      pending = null
    }
  }
  return tokens
}

/** "San Francisco," at the end of a line goes with "CA" at the start of the next. */
function joinWrapped(tokens: Token[]): Token[] {
  const joined: Token[] = []
  for (const token of tokens) {
    const last = joined.at(-1)
    if (last && /,$/.test(last.text) && token.line === last.line + 1 && token.field === null) last.text += ` ${token.text}`
    else joined.push({ ...token })
  }
  return joined
}

const matchContact = (text: string) => EMAIL.test(text) || findPhone(text) !== null

/**
 * Links whose address isn't printed: an icon with "janedoe", or just the word
 * "LinkedIn". Takes the address and returns the text that is left to read.
 */
function readLink(run: TextRun, basics: Basics): string {
  if (!run.link) return run.text
  const [, scheme = '', rest = ''] = /^(\w+):(?:\/\/)?(.*)$/s.exec(run.link) ?? []
  if (scheme === 'mailto') {
    if (EMAIL.test(run.text)) return run.text
    basics.email ||= decodeURIComponent(rest.split('?')[0] ?? '')
    return ' | '
  }
  if (scheme === 'tel') {
    if (findPhone(run.text)) return run.text
    basics.phone ||= rest
    return ' | '
  }
  const printed = normalizeHeading(run.text.replace(VALUE_NOTE, ''))
  const address = normalizeHeading(rest)
  if ((run.text.match(URL_PATTERN)?.length ?? 0) > 0 && address.includes(printed.replace(/^https? |^www /g, ''))) return run.text
  addLink(basics, rest)
  // "janedoe" or "LinkedIn" stood for the address; anything longer says something by itself.
  return address.includes(printed) || LABEL_INDEX.has(printed) || wordCount(run.text) <= 1 ? ' | ' : run.text
}

function addLink(basics: Basics, address: string): void {
  const text = address.replace(/^https?:\/\//i, '').replace(/^www\.(?=linkedin\.|github\.)/i, '').replace(/[?#].*$/, '').replace(/[/).,]+$/, '')
  const same = (a: string) => a.toLowerCase().replace(/^www\./, '')
  if (text && !basics.links.some((link) => same(link.text) === same(text))) basics.links.push(createItem(text))
}

function isContactToken(token: Token): boolean {
  return token.field !== null || EMAIL.test(token.text) || findPhone(token.text) !== null || (token.text.match(URL_PATTERN)?.length ?? 0) > 0
}

/** Moves any contact detail found in the token into `basics`; returns what is left. */
function takeContact({ text, field }: Token, basics: Basics): string {
  let rest = text.replace(VALUE_NOTE, '')
  // House numbers and postcodes are not phone numbers.
  if (field === 'location') return rest.trim()
  const email = EMAIL.exec(rest)?.[0]
  if (email) {
    basics.email ||= email
    rest = rest.replace(email, '')
  }
  for (const url of rest.match(URL_PATTERN) ?? []) {
    addLink(basics, url)
    rest = rest.replace(url, '')
  }
  // "LinkedIn: jane-doe" names a profile without spelling out its address.
  const handle = rest.trim().replace(/^[@/]/, '')
  if ((field === 'linkedin' || field === 'github') && /^[\w.-]{2,40}$/.test(handle)) {
    addLink(basics, field === 'linkedin' ? `linkedin.com/in/${handle}` : `github.com/${handle}`)
    return ''
  }
  const phone = findPhone(rest)
  if (phone) {
    basics.phone ||= phone
    rest = rest.replace(phone, '')
  }
  rest = rest.replace(/^[\s,;:|/–—-]+|[\s,;:|/–—-]+$/g, '').trim()
  if (rest && !basics.location && field !== 'headline' && isLocation(rest)) {
    basics.location = rest
    rest = ''
  }
  return rest
}

/* ---------- Name and headline ---------- */

const NAME = /^\p{L}[\p{L}'’.\s-]*$/u

function readsLikeName(text: string): boolean {
  const words = wordCount(text)
  return NAME.test(text) && words <= 5 && text.length <= 50 && !matchHeading(text) && !isLocation(text) && !DOCUMENT_TITLE.test(text)
}

/** Finds the name and marks its token: a labelled one, or else the largest text that reads like a name. */
function readName(lines: readonly TextLine[], tokens: Token[], basics: Basics): void {
  const labelled = tokens.find((token) => token.field === 'name' && readsLikeName(token.text))
  if (labelled) {
    const surname = tokens.find((token) => token.field === 'surname')?.text ?? ''
    basics.name = toNameCase(`${labelled.text} ${surname}`.trim())
    return
  }
  for (const token of tokens) if (token.field === 'name' || token.field === 'surname') token.field = null

  let best: { token: Token; first: string; separator: string; score: number } | null = null
  tokens.forEach((token, position) => {
    if (token.field !== null) return
    const separator = NAME_SEPARATOR.exec(token.text)
    const first = separator ? token.text.slice(0, separator.index) : token.text
    if (!readsLikeName(first)) return
    const line = lines[token.line]!
    const { size } = token
    // One word is rarely a full name, and "Marketing Manager" never is.
    const score = size + (line.bold ? 1 : 0) - (wordCount(first) === 1 ? 2 : 0) - (roleScore(first) > 0 ? 6 : 0) - position * 0.2
    if (!best || score > best.score) best = { token, first, separator: separator?.[0] ?? '', score }
  })
  if (!best) return
  const { token, first, separator } = best as { token: Token; first: string; separator: string }

  let name = first
  let role = separator ? token.text.slice(first.length + separator.length) : ''
  const at = tokens.indexOf(token)
  // Large names often take several lines: "DANIEL" over "WHITMORE".
  for (let above = token; ; ) {
    const next = tokens[at + 1]
    const [line, nextLine] = [lines[above.line]!, next && lines[next.line]]
    const continues = next && nextLine && next.line === above.line + 1 && next.field === null && Math.abs(next.size - token.size) < 0.6 && token.size >= 16
    if (!continues) break
    if (role) role = `${role} ${next.text}`
    else if (nextLine.bold === line.bold && readsLikeName(next.text) && wordCount(`${name} ${next.text}`) <= 5) name = `${name} ${next.text}`
    else break
    tokens.splice(at + 1, 1)
    above = next
  }
  basics.name = toNameCase(name)
  token.field = 'name'
  if (role) tokens.splice(at + 1, 0, { text: role, field: null, line: token.line, size: token.size })
}

/** "Marketing Manager — Bologna, Italy", "Engineer, Valencia, Spain". */
function peelLocation(text: string): { rest: string; place: string } | null {
  const [, rest, place] = /^(.+?)\s+[–—-]\s+([^–—]+)$/u.exec(text) ?? []
  return rest && place && isLocation(place) ? { rest, place } : peelPlace(text)
}

/** "jane.doe@example.com" tells the name of a resume that only prints it as a picture. */
function nameFromEmail(email: string): string {
  const parts = email.split('@')[0]!.split(/[._]/)
  return parts.length === 2 && parts.every((part) => /^\p{L}{3,}$/u.test(part)) ? toNameCase(parts.join(' ').toUpperCase()) : ''
}

/** The line that says what the person does: labelled, naming a job, or simply right under the name. */
function pickHeadline(tokens: readonly Token[], nameAt: number): Token | null {
  // The first line of a paragraph is no headline, even when it starts with the job title.
  const isProse = (token: Token) => wordCount(token.text) >= 8 && tokens.some((other) => other.line === token.line + 1 && other.size === token.size && wordCount(other.text) >= 5)
  const candidates = tokens.filter(
    (token) => token.field === 'headline' || (token.field === null && wordCount(token.text) <= 14 && !isProse(token) && !/\p{Ll}{2}[.!?]$/u.test(token.text) && /\p{L}{2}/u.test(token.text) && matchFieldLabel(token.text) === null),
  )
  const distance = (token: Token) => (nameAt === -1 ? token.line : Math.abs(token.line - nameAt))
  return (
    candidates.find((token) => token.field === 'headline') ??
    candidates.find((token) => distance(token) <= 3 && roleScore(token.text) > 0) ??
    candidates.find((token) => distance(token) <= 2 && token.line >= nameAt) ??
    null
  )
}
