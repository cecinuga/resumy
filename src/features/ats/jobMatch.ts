import { matchHeading } from '../import/headings'
import { printableResume, printedText } from '../resume/model/printable'
import type { EntryBlock, Resume } from '../resume/model/types'
import { monthsCovered, parsePeriod, type Period } from './dates'
import { degreesIn, type Degree, type JobRequirements, type Keyword } from './jobAd'
import { fold, hasTerm, searchable, type SearchText } from './terms'

/**
 * How well a resume covers what a job ad asks for, from 0 to 100.
 *
 * Systems that rank candidates compare them with the criteria of one job:
 * skills, titles, years of experience, education and languages, each with a
 * weight, and required ones above nice-to-haves. Weights differ from company
 * to company; these are Resumy's, shown next to the result. As in those
 * systems, criteria the ad doesn't mention are left out and the weights of
 * the others grow to fill 100:
 * https://support.greenhouse.io/hc/en-us/articles/41396009937307-Talent-Matching
 * https://docs.oracle.com/en/cloud/saas/taleo-enterprise/21b/otfru/prescreening-candidates.html
 * https://developer.textkernel.com/tx-platform/v9/search-match/overview/querying/
 */
const WEIGHTS = { skills: 50, title: 20, years: 15, degree: 10, languages: 5 } as const

export type Criterion = keyof typeof WEIGHTS

export interface CriterionResult {
  id: Criterion
  /** Its share of the score, in percent, among the criteria this ad has. */
  weight: number
  /** From 0 to 1. */
  met: number
  /** What was found, in a few words. */
  detail: string
}

export interface JobMatch {
  score: number
  criteria: CriterionResult[]
  found: Keyword[]
  /** Required skills first. */
  missing: Keyword[]
}

export const DEGREE_NAMES: Record<Degree, string> = {
  1: 'school diploma',
  2: 'bachelor’s degree',
  3: 'master’s degree',
  4: 'doctorate',
}

/** Words of a title that don't say what the job is: level, contract, "(m/f/d)". */
const TITLE_NOISE = new Set(
  (
    'senior junior sr jr lead principal staff mid level entry intern internship trainee stage head chief i ii iii iv of the a an and for in at to di e il la per con de y et und der die das ' +
    'full time part remote hybrid onsite contract permanent temporary freelance m f d w x h mf mfd fmd gn all genders'
  ).split(' '),
)

const titleWords = (title: string) =>
  fold(title)
    .split(/[^\p{L}\p{N}+#.]+/u)
    .filter((word) => word && !TITLE_NOISE.has(word))

/** The share of the words of the job's title found in the closest title of the resume. */
function matchTitle(wanted: string, titles: readonly string[]): { met: number; closest: string } {
  // "Frontend Developer - Milan (m/f/d)": the job is what comes first.
  const words = titleWords(wanted.split(/\s[-–—|]\s|[(,|]/)[0] ?? '')
  let best = { met: 0, closest: '' }
  if (!words.length) return best
  for (const title of titles) {
    const own = new Set(titleWords(title))
    const met = words.filter((word) => own.has(word)).length / words.length
    if (met > best.met) best = { met, closest: title }
  }
  return best
}

const matches = (text: SearchText, { names }: Keyword) => names.some((name) => hasTerm(text, name))

const covered = (keywords: readonly Keyword[], found: ReadonlySet<Keyword>) => {
  const sum = (list: readonly Keyword[]) => list.reduce((total, { weight }) => total + weight, 0)
  return sum(keywords.filter((keyword) => found.has(keyword))) / sum(keywords)
}

const years = (count: number) => `${count} ${count === 1 ? 'year' : 'years'}`

/** Null when the ad has nothing to compare with. */
export function matchJob(input: Resume, job: JobRequirements, today = new Date()): JobMatch | null {
  const resume = printableResume(input)
  const text = searchable(printedText(resume))
  const entriesIn = (kind: string) =>
    resume.sections
      .filter((section) => matchHeading(section.title) === kind)
      .flatMap((section) => section.blocks.filter((block): block is EntryBlock => block.type === 'entry'))
  const jobs = entriesIn('experience')

  const results: { id: Criterion; met: number; detail: string }[] = []

  const foundSkills = new Set(job.skills.filter((skill) => matches(text, skill)))
  if (job.skills.length) {
    results.push({ id: 'skills', met: covered(job.skills, foundSkills), detail: `${foundSkills.size} of ${job.skills.length} found` })
  }

  if (titleWords(job.title).length) {
    const { met, closest } = matchTitle(job.title, [resume.basics.headline, ...jobs.map(({ title }) => title)])
    results.push({ id: 'title', met, detail: closest ? `closest is “${closest}”` : `“${job.title}” isn’t among your titles` })
  }

  if (job.years) {
    const periods = jobs.map(({ date }) => parsePeriod(date, today)).filter((period): period is Period => period !== null)
    const have = monthsCovered(periods) / 12
    // Rounded to half years, so eleven months are not less than "1 year".
    const rounded = Math.round(have * 2) / 2
    results.push({ id: 'years', met: Math.min(1, rounded / job.years), detail: `${years(rounded)}, ${job.years} asked` })
  }

  if (job.degree) {
    const studies = resume.sections.filter((section) => matchHeading(section.title) === 'education')
    const own = degreesIn(printedText({ ...resume, basics: { ...resume.basics, name: '', headline: '' }, sections: studies }))[0]
    const met = own ? (own >= job.degree ? 1 : own === job.degree - 1 ? 0.5 : 0) : 0
    results.push({ id: 'degree', met, detail: own ? `${DEGREE_NAMES[own]}, ${DEGREE_NAMES[job.degree]} asked` : `${DEGREE_NAMES[job.degree]} asked, none recognized` })
  }

  const foundLanguages = new Set(job.languages.filter((language) => matches(text, language)))
  if (job.languages.length) {
    const absent = job.languages.filter((language) => !foundLanguages.has(language)).map(({ label }) => label)
    results.push({
      id: 'languages',
      met: covered(job.languages, foundLanguages),
      detail: absent.length ? `${absent.join(', ')} not mentioned` : job.languages.map(({ label }) => label).join(', '),
    })
  }

  // A title alone is not an ad.
  if (!results.some(({ id }) => id !== 'title')) return null
  const totalWeight = results.reduce((sum, { id }) => sum + WEIGHTS[id], 0)
  const criteria = results.map((result) => ({ ...result, weight: Math.round((WEIGHTS[result.id] / totalWeight) * 100) }))
  const score = Math.round((results.reduce((sum, { id, met }) => sum + WEIGHTS[id] * met, 0) / totalWeight) * 100)

  return {
    score,
    criteria,
    found: job.skills.filter((skill) => foundSkills.has(skill)),
    missing: job.skills.filter((skill) => !foundSkills.has(skill)).sort((a, b) => Number(b.required) - Number(a.required) || b.weight - a.weight),
  }
}
