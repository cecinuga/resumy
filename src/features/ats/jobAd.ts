import { guessLanguage } from '../resume/model/language'
import { SKILL_LIST } from './skills'
import { findTerm, fold, searchable, type Span } from './terms'

/**
 * Reads what a job ad asks for, as the criteria an ATS is set up with:
 * skills (required or nice to have), job title, years of experience, degree
 * and languages. It works on the words and headings ads have in common, in
 * English, Italian, Spanish, French and German, and runs in the browser.
 */

export interface JobAd {
  /** The title of the job; when empty it is taken from the first line of the text. */
  title: string
  text: string
}

export interface Keyword {
  label: string
  /** The names that count as a match (see findTerm). */
  names: readonly string[]
  required: boolean
  /** How much it counts next to a required skill, which is 1. */
  weight: number
}

/** 1 school diploma, 2 bachelor's, 3 master's, 4 doctorate. */
export type Degree = 1 | 2 | 3 | 4

export interface JobRequirements {
  title: string
  skills: Keyword[]
  languages: Keyword[]
  /** Years of experience. */
  years: number | null
  degree: Degree | null
}

/** Far longer than any ad: a guard against pasting a whole book. */
export const MAX_AD_LENGTH = 30_000

/* ---------- The parts of an ad ---------- */

/** What a part of the ad is about; "other" is the company, the benefits, how to apply. */
type Zone = 'required' | 'preferred' | 'other'

const PREFERRED =
  /nice[ -]to[ -]haves?|good to have|preferred|bonus(?: points)?|(?:is|are|as) (?:a|an) (?:strong |big |huge )?(?:plus|advantage|asset)|(?:^|\W)plus(?:es)?:?$|desirable|preferenziali?|preferibil|gradit[oaei]|costituisc\w+ titolo|(?:un|e un) plus|deseable|valorable|se valorara|un atout|souhaite|apprecie|von vorteil|wunschenswert|idealerweise/
const REQUIRED =
  /requirements?|required|must[ -]haves?|qualifications|what you(?:'ll)? (?:need|bring|have)|who you are|you have|your profile|about you|skills|responsibilities|what you(?:'ll| will) do|the role|your role|duties|requisiti|competenze|cosa cerchiamo|chi cerchiamo|il tuo profilo|responsabilita|attivita|mansioni|cosa farai|requisitos|funciones|responsabilidades|tu perfil|que buscamos|profil recherche|votre profil|missions?|competences|anforderungen|dein profil|ihr profil|aufgaben|das bringst du mit|qualifikation/
const OTHER =
  /what we offer|we offer|benefits|perks|about us|about the company|who we are|our company|why join|why work|compensation|salary|how to apply|equal opportunit|our values|cosa offriamo|offriamo|chi siamo|l'azienda|la nostra azienda|benefit|come candidarsi|retribuzione|que ofrecemos|ofrecemos|sobre nosotros|quienes somos|beneficios|nous offrons|ce que nous offrons|qui sommes nous|a propos de nous|avantages|wir bieten|was wir bieten|uber uns|unser angebot/

const BULLET = /^\s*(?:[•●○◦▪■□‣⁃∙·►▸➢➤→✓✔*–—-]|\d{1,2}[.)])\s+/

interface AdLine {
  text: string
  zone: Zone
}

const startsWith = (pattern: RegExp, text: string) => (pattern.exec(text)?.index ?? Infinity) <= 'our '.length

function readLines(text: string): AdLine[] {
  const lines: AdLine[] = []
  let zone: Zone = 'required'
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(BULLET, '').trim()
    if (!line) continue
    const folded = fold(line)
    const isHeading = !BULLET.test(raw) && folded.split(' ').length <= 6 && !/[.,;]|:./.test(line)
    if (isHeading) {
      // "Python is a plus" or "Experience with benefits" are not headings: those start with the words that matter.
      const next = startsWith(OTHER, folded) ? 'other' : startsWith(PREFERRED, folded) ? 'preferred' : REQUIRED.test(folded) ? 'required' : null
      if (next) zone = next
    }
    // "5 years with Python. Knowledge of Go is a plus." asks for two different things.
    for (const sentence of line.split(/(?<=[.;!?])\s+(?=\p{Lu})/u)) {
      lines.push({ text: sentence, zone: zone === 'required' && !isHeading && PREFERRED.test(fold(sentence)) ? 'preferred' : zone })
    }
  }
  return lines
}

/* ---------- Skills ---------- */

const GENERAL_WEIGHT = 0.5
const PREFERRED_WEIGHT = 0.5
/** Names picked up by their look, not from the list of skills, are less certain. */
const UNLISTED_WEIGHT = 0.5
const MAX_UNLISTED = 12

function listedSkills(required: string, preferred: string): Keyword[] {
  const texts = [required, preferred].map(searchable)
  const found = SKILL_LIST.map((skill) => ({
    skill,
    spans: texts.map((text) => skill.names.flatMap((name) => findTerm(text, name))),
  })).filter(({ spans }) => spans.some((list) => list.length > 0))

  /** "React Native" alone doesn't also ask for React. */
  const standsAlone = (index: number, [start, end]: Span, own: object) =>
    !found.some(
      ({ skill, spans }) =>
        skill !== own && spans[index]!.some(([from, to]) => from <= start && to >= end && to - from > end - start),
    )

  return found.flatMap(({ skill, spans }) => {
    const [inRequired, inPreferred] = spans.map((list, index) => list.some((span) => standsAlone(index, span, skill)))
    if (!inRequired && !inPreferred) return []
    const weight = (inRequired ? 1 : PREFERRED_WEIGHT) * (skill.general ? GENERAL_WEIGHT : 1)
    return [{ label: skill.label, names: skill.names, required: Boolean(inRequired), weight }]
  })
}

/** Capitalized words and acronyms of ads that are not skills. */
const NOT_SKILLS = new Set(
  (
    'us usa eu uk uae emea apac latam dach ceo cto cfo coo cio vp svp hr it faq pto eeo eoe lgbt lgbtq lgbtqia ral ccnl cv pdf usd eur gbp chf am pm ok asap ' +
    'wfh tbd na n/a id ip ad da al la le il lo gli una uno per con non the a an and or our we you your this that who what why how if as at by for from in of on to with ' +
    'bachelor master phd bsc msc ba bs ms mba bsc/msc degree university college engineering computer science economics diploma laurea economia informatica ingegneria ' +
    'english italian spanish french german portuguese dutch chinese japanese arabic russian polish ' +
    'january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday ' +
    'europe italy spain france germany london milan milano rome roma madrid barcelona paris berlin remote hybrid onsite full time part senior junior lead ' +
    'i ii iii iv v fte llc inc ltd gmbh srl spa sa ag m f d x w ideal ideally strong excellent good experience knowledge ability proven minimum preferred required bonus plus familiarity understanding'
  ).split(' '),
)

const NAME = String.raw`[\p{Lu}\d][\p{L}\d+#&.]*[\p{L}\d+#]`
/** A name after a word that introduces a tool, or in the middle of a list. */
const INTRODUCED = new RegExp(
  String.raw`(?:\b(?:with|in|of|using|like|as|and|or|con|di|come|su|e|o|y|en|como|avec|de|comme|et|ou)\s|[,(/:]\s?)(${NAME}(?:\s${NAME}){0,2})`,
  'gu',
)
const ACRONYM = /(?<![\p{L}\d&.])(?=[\p{L}\d&]*\p{Lu}[\p{L}\d&]*\p{Lu})[\p{Lu}\d][\p{Lu}\d&]{1,9}(?![\p{L}\d&])/gu

/** "Based in Lyon", "la sede di Torino": where the job is, not what it asks for. */
const PLACE_BEFORE = /(?:based|located|office|offices|headquarters|sede|ufficio|uffici|zona|area|provincia|citta|ciudad|oficina|bureau|bureaux|base|region|regione|remotely|relocate|relocation)\s(?:in|to|di|a|en|de|of|near|around)?\s*$/

function introducedNames(text: string): string[] {
  return [...text.matchAll(INTRODUCED)].flatMap((match) => {
    const name = match[1]!
    const start = match.index + match[0].length - name.length
    return PLACE_BEFORE.test(fold(text.slice(Math.max(0, start - 30), start))) ? [] : [name]
  })
}

/** Names that look like tools, standards or methods but are not in the list: "HL7", "Contentful". */
function unlistedNames(lines: readonly AdLine[], language: string, known: (name: string) => boolean): Keyword[] {
  const found = new Map<string, Keyword>()
  for (const { text, zone } of lines) {
    if (zone === 'other') continue
    // In a line all in capitals everything looks like an acronym.
    if (text === text.toUpperCase()) continue
    const names = [...text.matchAll(ACRONYM)].map(([name]) => name)
    // German capitalizes every noun, so there only acronyms stand out.
    if (language !== 'de') names.push(...introducedNames(text))
    for (const name of names) {
      const words = fold(name).split(' ')
      if (words.some((word) => NOT_SKILLS.has(word)) || /^[\d.]+$/.test(name) || name.length < 2 || known(name)) continue
      const key = words.join(' ')
      const required = zone === 'required' || Boolean(found.get(key)?.required)
      found.set(key, { label: name, names: [name], required, weight: UNLISTED_WEIGHT * (required ? 1 : PREFERRED_WEIGHT) })
    }
  }
  return [...found.values()].slice(0, MAX_UNLISTED)
}

/* ---------- Title, years, degree, languages ---------- */

const ROLE =
  /(?<!\p{L})(?:engineer|developer|manager|designer|analyst|scientist|consultant|specialist|director|intern|lead|architect|officer|assistant|coordinator|administrator|technician|head of|nurse|teacher|accountant|recruiter|writer|editor|sales|representative|associate|operator|driver|chef|cook|waiter|receptionist|cashier|clerk|supervisor|researcher|lawyer|ingegnere|sviluppator[ei]|sviluppatrice|responsabile|tecnico|consulente|impiegat[oa]|addett[oa]|operai[oa]|infermier[ea]|insegnante|contabile|progettista|stagista|ingenier[oa]|desarrollador|tecnic[oa]|gerente|enfermer[oa]|ingenieur|developpeur|charge|technicien|infirmi|\p{L}*(?:entwickler|leiter|berater|kaufmann|kauffrau|mitarbeiter|ingenieur|techniker|pfleger|verkaufer))/u

function readTitle(ad: JobAd): string {
  if (ad.title.trim()) return ad.title.trim()
  const lines = ad.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 4)
  const labelled = lines.map((line) => /^(?:job title|position|role|posizione|ruolo|puesto|poste|stelle)\s*:\s*(.+)$/iu.exec(line)?.[1]).find(Boolean)
  return labelled ?? lines.find((line) => line.split(/\s+/).length <= 9 && !/[.!?:]$/.test(line) && ROLE.test(fold(line))) ?? ''
}

const YEARS =
  /(?<!\d)(\d{1,2})\s*\+?\s*(?:(?:-|–|to|a|bis|o piu)\s*\d{1,2}\s*)?\+?\s*(?:years?|yrs?|anni|anos|ans|jahren?)(?!\p{L})/gu
const EXPERIENCE = /experien|esperienz|erfahrung|background|track record|in a similar|in ruol/
const ABOUT_COMPANY = /\b(?:we have|we've|our|founded|nostra|nostro|abbiamo|nuestra|notre|nous avons|unser|wir haben|wir sind|since|dal)\b/

function readYears(lines: readonly AdLine[]): number | null {
  const years = lines
    .filter(({ zone }) => zone === 'required')
    .map(({ text }) => fold(text))
    .filter((text) => EXPERIENCE.test(text) && !ABOUT_COMPANY.test(text))
    .flatMap((text) => [...text.matchAll(YEARS)].map((match) => Number(match[1])))
    .filter((value) => value >= 1 && value <= 15)
  return years.length ? Math.max(...years) : null
}

const DEGREES: readonly [Degree, RegExp][] = [
  [4, /(?<!\p{L})(?:ph\.? ?d|doctorate|doctoral|dottorato|doctorado|doctorat|promotion in|doktor)(?!\p{L})/u],
  [
    3,
    /(?<!\p{L})(?:master(?:'?s)? (?:degree|in|of|di|en)|master's|masters|m\.? ?sc|m\.eng|meng|mba|laurea (?:magistrale|specialistica)|magistrale|master universitario|maestria|masterabschluss|masterstudium|diplom(?:ingenieur)?)(?!\p{L})/u,
  ],
  [
    2,
    /(?<!\p{L})(?:bachelor(?:'?s)?|b\.? ?sc|b\.eng|beng|b\.a\.|b\.s\.|laurea(?: triennale)?|laureat[oaie]|(?:university|college|undergraduate|associate'?s?) degree|degree in|licenciatura|grado en|titulacion universitaria|licence|bac ?\+ ?[35]|hochschulabschluss|abgeschlossenes studium|studium)(?!\p{L})/u,
  ],
  [
    1,
    /(?<!\p{L})(?:high school|secondary school|diploma|ged|maturita|istituto tecnico|liceo|bachillerato|baccalaureat|abitur|ausbildung)(?!\p{L})/u,
  ],
]

/** The degrees named in a text, highest first. */
export function degreesIn(text: string): Degree[] {
  const folded = fold(text)
  return DEGREES.filter(([, pattern]) => pattern.test(folded)).map(([degree]) => degree)
}

/** The lowest degree that will do: "Bachelor's or Master's" asks for a bachelor's. */
function readDegree(lines: readonly AdLine[]): Degree | null {
  for (const { text, zone } of lines) {
    if (zone !== 'required') continue
    // "... or equivalent experience" makes it optional.
    if (/equivalent|equipollente|equivalente|gleichwertig|vergleichbar/.test(fold(text))) continue
    const degree = degreesIn(text).at(-1)
    if (degree) return degree
  }
  return null
}

const LANGUAGES = `English|inglese|inglés|anglais|Englisch
Italian|italiano|italien|Italienisch
Spanish|spagnolo|español|castellano|espagnol|Spanisch
French|francese|francés|français|Französisch
German|tedesco|alemán|allemand|Deutsch
Portuguese|portoghese|portugués|portugais|Portugiesisch
Dutch|olandese|neerlandés|néerlandais|Niederländisch
Polish|polacco|polaco|polonais|Polnisch
Russian|russo|ruso|russe|Russisch
Chinese|Mandarin|cinese|chino|chinois|Chinesisch
Japanese|giapponese|japonés|japonais|Japanisch
Arabic|arabo|árabe|arabe|Arabisch
Turkish|turco|turc|Türkisch
Romanian|rumeno|rumano|roumain|Rumänisch
Swedish|svedese|sueco|suédois|Schwedisch`
  .split('\n')
  .map((line) => line.split('|'))

/** Next to one of these, "German" is a language to speak, not a "German company". */
const SPOKEN =
  /fluen|proficien|speak|spoken|written|language|native|mother tongue|knowledge of|command of|lingua|parlat|scritt|conoscenza|padronanza|madrelingua|idioma|nivel|dominio|hablad|langue|courant|parle|maitrise|niveau|sprache|kenntnisse|fliessend|verhandlungssicher|(?<!\p{L})[abc][12](?!\p{L})/u

function readLanguages(lines: readonly AdLine[]): Keyword[] {
  return LANGUAGES.flatMap((names) => {
    const asking = lines.filter(({ text, zone }) => {
      if (zone === 'other' || !SPOKEN.test(fold(text))) return false
      const searched = searchable(text)
      return names.some((name) => findTerm(searched, name).length > 0)
    })
    if (!asking.length) return []
    const required = asking.some(({ zone }) => zone === 'required')
    return [{ label: names[0]!, names, required, weight: required ? 1 : PREFERRED_WEIGHT }]
  })
}

export function readJobAd(ad: JobAd): JobRequirements {
  const text = ad.text.slice(0, MAX_AD_LENGTH)
  const lines = readLines(text)
  const textOf = (zone: Zone) =>
    lines
      .filter((line) => line.zone === zone)
      .map((line) => line.text)
      .join('\n')

  const listed = listedSkills(textOf('required'), textOf('preferred'))
  const title = readTitle(ad)
  const languages = readLanguages(lines)
  // What the list, the languages and the title already cover is not a new name.
  const covered = searchable([...listed, ...languages].flatMap(({ names }) => names).join('\n') + `\n${title}`)
  const isKnown = (name: string) => findTerm(covered, name).length > 0 || listed.some(({ names }) => findTerm(searchable(name), names[0]!).length > 0)

  return {
    title,
    skills: [...listed, ...unlistedNames(lines, guessLanguage(text), isKnown)].sort((a, b) => b.weight - a.weight),
    languages,
    years: readYears(lines),
    degree: readDegree(lines),
  }
}
