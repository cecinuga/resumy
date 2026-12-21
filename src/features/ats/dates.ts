/**
 * Reads the dates of a job the way hiring software does: into months it can
 * count, to work out years of experience and put jobs in order.
 */

/** Months are counted from year 0, so two of them can be compared and subtracted. */
export interface Period {
  start: number
  /** The month after the last one worked. */
  end: number
  current: boolean
  /** Whether both ends name a month, not only a year. */
  exact: boolean
}

/** First letters of the month names in English, Italian, Spanish, French and German, without accents. */
const MONTH_PREFIXES: readonly (readonly string[])[] = [
  ['jan', 'gen', 'ene'],
  ['feb', 'fev'],
  ['mar', 'mrz'],
  ['apr', 'abr', 'avr'],
  ['may', 'mag', 'mai'],
  ['jun', 'giu', 'juin'],
  ['jul', 'lug', 'juil'],
  ['aug', 'ago', 'aou'],
  ['sep', 'set'],
  ['oct', 'ott', 'okt'],
  ['nov'],
  ['dec', 'dic', 'dez'],
]

const PRESENT =
  /(?<!\p{L})(?:present|presente|current|currently|now|today|ongoing|oggi|attuale|in corso|actualidad|actual|actualmente|aujourd'?hui|heute|jetzt)(?!\p{L})/u

const YEAR = String.raw`(?:19|20)\d{2}`
const POINT = new RegExp(
  [
    String.raw`(?<name>\p{L}{3,})\.?\s*(?:de\s+)?(?<nameYear>${YEAR})`,
    String.raw`(?<!\d)(?<month>\d{1,2})\s*[/.-]\s*(?<monthYear>${YEAR})`,
    String.raw`(?<isoYear>${YEAR})\s*[/.-]\s*(?<isoMonth>0[1-9]|1[0-2])(?!\d)`,
    String.raw`(?<year>${YEAR})`,
  ].join('|'),
  'gu',
)

function monthNumber(name: string): number | null {
  const index = MONTH_PREFIXES.findIndex((prefixes) => prefixes.some((prefix) => name.startsWith(prefix)))
  return index === -1 ? null : index
}

interface Point {
  year: number
  month: number | null
}

function readPoints(text: string): Point[] {
  return [...text.matchAll(POINT)].map(({ groups = {} }) => {
    const year = Number(groups.nameYear ?? groups.monthYear ?? groups.isoYear ?? groups.year)
    const digits = groups.month ?? groups.isoMonth
    const month = digits ? Number(digits) - 1 : groups.name ? monthNumber(groups.name) : null
    return { year, month: month !== null && month >= 0 && month < 12 ? month : null }
  })
}

const monthsSinceZero = (date: Date) => date.getFullYear() * 12 + date.getMonth()

/** "Mar 2021 – Present", "03/2018 - 06/2020", "2015 – 2017"; null when there is no start and end. */
export function parsePeriod(text: string, today = new Date()): Period | null {
  const value = text.normalize('NFD').replace(/\p{M}/gu, '').replace(/\u2019/g, "'").toLowerCase()
  const [first, second] = readPoints(value)
  if (!first) return null
  const current = PRESENT.test(value) || (!second && /^(?:since|dal|da|desde|depuis|seit)\s/.test(value))
  if (!second && !current) return null

  const start = first.year * 12 + (first.month ?? 0)
  if (current || !second) {
    return { start, end: Math.max(start, monthsSinceZero(today) + 1), current: true, exact: first.month !== null }
  }
  // "2015 – 2017" says nothing about months: count the two years between them.
  const bothMonths = first.month !== null && second.month !== null
  const end = second.year * 12 + (second.month === null ? 0 : second.month + 1)
  if (end < start) return null
  return { start, end: Math.max(end, start + (bothMonths ? 1 : 6)), current: false, exact: bothMonths }
}

/** Months covered by at least one period: two jobs at once count once. */
export function monthsCovered(periods: readonly Period[]): number {
  let total = 0
  let reached = -Infinity
  for (const { start, end } of [...periods].sort((a, b) => a.start - b.start)) {
    total += Math.max(0, end - Math.max(start, reached))
    reached = Math.max(reached, end)
  }
  return total
}
