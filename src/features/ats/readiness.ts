import { fieldIds } from '../editor/sheet/focus'
import { matchHeading } from '../import/headings'
import { EMAIL, findPhone, wordCount } from '../import/patterns'
import type { SectionPresetId } from '../resume/model/sectionPresets'
import { printableResume, printedText } from '../resume/model/printable'
import { hasItems, type EntryBlock, type Resume, type Section } from '../resume/model/types'
import { parsePeriod } from './dates'
import { hasTerm, searchable } from './terms'

/**
 * How completely hiring software can read a resume, from 0 to 100.
 *
 * There is no score that every applicant tracking system shares. What they
 * share is the first step: reading the file into fields (contacts, jobs,
 * dates, schools, skills) that recruiters then search and filter. These
 * checks follow what the makers of that software publish about it, mainly
 * the "Resume Quality" codes of Textkernel's parser (quoted as TK-nnn) and
 * Greenhouse's list of reasons a resume doesn't parse:
 * https://developer.textkernel.com/tx-platform/v10/resume-parser/overview/parser-output
 * https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse
 * The points are Resumy's own: more for what loses more information.
 */

export interface AtsCheck {
  id: string
  /** What it is worth; all checks together are worth 100. */
  points: number
  /** The share of the points the resume gets, from 0 to 1. */
  earned: number
  /** The check when it passes: "Email address". */
  name: string
  /** What to do about it, when it doesn't: "Add your email address". */
  fix: string
  why: string
  /** The field on the sheet to fix (see focus.ts), when there is one. */
  field?: string
}

export interface AtsReadiness {
  score: number
  checks: AtsCheck[]
}

/** Enough text for a recruiter's search to find something. */
const ENOUGH_WORDS = 150
const ENOUGH_SKILLS = 6
const SKILLS_IN_USE = 3

const ODD_CHARACTERS = /[\uE000-\uF8FF\u2580-\u259F★☆✦✪⬤◉◯⭐]|(?![©®™‼⁉↔↩↪▪▫◻◼◽◾✓✔➡])\p{Extended_Pictographic}/u
/** "J A N E": letters spaced apart read as separate words. */
const SPACED_LETTERS = /(?<![\p{L}\p{N}])(?:\p{L} ){3,}\p{L}(?![\p{L}\p{N}])/u
const PERSONAL_DATA =
  /(?<!\p{L})(?:date of birth|birth ?date|born on|marital status|passport (?:no|number)|social security|data di nascita|nat[oa] (?:a|il)|stato civile|codice fiscale|fecha de nacimiento|estado civil|date de naissance|situation familiale|geburtsdatum|familienstand)(?!\p{L})/iu

const isEntry = (block: { type: string }): block is EntryBlock => block.type === 'entry'
const entriesOf = (sections: readonly Section[]) => sections.flatMap((section) => section.blocks.filter(isEntry))

export function scoreReadiness(input: Resume, today = new Date()): AtsReadiness {
  const resume = printableResume(input)
  const { basics, sections } = resume
  const text = printedText(resume).trim()
  const checks: AtsCheck[] = []
  const check = (points: number, passed: boolean | number, details: Omit<AtsCheck, 'points' | 'earned'>) => {
    checks.push({ points, earned: Math.min(1, Math.max(0, Number(passed))), ...details })
  }

  const kinds = new Map(sections.map((section) => [section.id, matchHeading(section.title)]))
  const ofKind = (...wanted: SectionPresetId[]) => sections.filter((section) => wanted.some((kind) => kinds.get(section.id) === kind))
  const sectionField = (section: Section | undefined) => section && fieldIds.section(section.id)
  /** The section as it is on the sheet, even while it is empty and so not printed. */
  const onSheet = (kind: SectionPresetId) => input.sections.find((section) => !section.hidden && matchHeading(section.title) === kind)
  const firstFieldOf = (kind: SectionPresetId) => {
    const section = onSheet(kind)
    const block = section?.blocks[0]
    if (!section || !block) return sectionField(section)
    if (block.type === 'tags') return fieldIds.tagInput(block.id)
    if (block.type === 'list') return block.items[0] ? fieldIds.item(block.items[0].id) : sectionField(section)
    return fieldIds.block(block.id, block.type === 'entry' ? 'title' : 'text')
  }

  /* ---------- Contact details ---------- */

  // TK-302
  check(5, basics.name.split(/\s+/).length >= 2 ? 1 : basics.name ? 0.5 : 0, {
    id: 'name',
    name: 'Full name',
    fix: basics.name ? 'Write your first and last name' : 'Add your full name',
    why: 'Your profile in the system is created under it.',
    field: fieldIds.basics('name'),
  })
  // TK-211, TK-441
  check(8, EMAIL.test(basics.email), {
    id: 'email',
    name: 'Email address',
    fix: basics.email ? 'Check your email address' : 'Add your email address',
    why: 'Systems use it to write to you and to keep your applications together.',
    field: fieldIds.basics('email'),
  })
  // TK-212, TK-441
  check(5, findPhone(basics.phone) !== null, {
    id: 'phone',
    name: 'Phone number',
    fix: basics.phone ? 'Check your phone number' : 'Add a phone number',
    why: 'It is one of the fields every system looks for.',
    field: fieldIds.basics('phone'),
  })
  // TK-213 asks for a street address; a city is what recruiters filter by.
  check(4, basics.location !== '', {
    id: 'location',
    name: 'City',
    fix: 'Add your city',
    why: 'Recruiters filter candidates by place. A city is enough, no street needed.',
    field: fieldIds.basics('location'),
  })

  /* ---------- Work experience ---------- */

  const experience = ofKind('experience')
  const known = experience.length > 0
  /** Without an experience section, dated projects and volunteering are the closest thing to jobs. */
  const jobs = entriesOf(known ? experience : ofKind('projects', 'volunteering'))
  const unnamed = sections.find((section) => !kinds.get(section.id) && section.blocks.some((block) => isEntry(block) && parsePeriod(block.date, today)))
  // TK-413, TK-415
  check(10, known ? 1 : jobs.length ? 0.5 : 0, {
    id: 'experience',
    name: 'Experience section',
    fix: known || !unnamed ? 'Add your work experience' : `Rename “${unnamed.title || 'Untitled section'}” to Experience`,
    why: 'Software finds your jobs by this heading. Internships, freelance and part-time work count too.',
    field: known || !unnamed ? firstFieldOf('experience') : sectionField(unnamed),
  })

  /** Points shared among entries; without any entry, the points are lost with the missing section. */
  const checkEach = (
    points: number,
    entries: readonly EntryBlock[],
    passes: (entry: EntryBlock) => boolean,
    field: 'title' | 'subtitle' | 'date',
    details: Omit<AtsCheck, 'points' | 'earned' | 'field'>,
  ) => {
    const failing = entries.filter((entry) => !passes(entry))
    check(points, entries.length ? 1 - failing.length / entries.length : 0, {
      ...details,
      field: failing[0] && fieldIds.block(failing[0].id, field),
    })
  }

  // TK-221
  checkEach(6, jobs, (job) => job.title !== '', 'title', {
    id: 'job-titles',
    name: 'A title for every job',
    fix: 'Give every job a title',
    why: 'Recruiters search by job title, and matching compares it with the job on offer.',
  })
  // TK-222
  checkEach(6, jobs, (job) => job.subtitle !== '', 'subtitle', {
    id: 'job-companies',
    name: 'A company for every job',
    fix: 'Name the company of every job',
    why: 'A job without its employer may not be recorded as a job.',
  })
  // TK-418, TK-419, TK-224, TK-225
  const periods = jobs.map((job) => parsePeriod(job.date, today))
  checkEach(8, jobs, (job) => parsePeriod(job.date, today) !== null, 'date', {
    id: 'job-dates',
    name: 'Start and end dates for every job',
    fix: 'Write when every job started and ended',
    why: 'Years of experience are calculated from them. Write them like “Mar 2021 – Present”.',
  })
  checkEach(2, jobs, (job) => parsePeriod(job.date, today)?.exact ?? false, 'date', {
    id: 'job-months',
    name: 'Months in job dates',
    fix: 'Add the months to your job dates',
    why: '“2020 – 2021” can mean two months or two years.',
  })
  const outOfOrder = jobs.findIndex((_, index) => {
    const [above, here] = [periods[index - 1], periods[index]]
    return Boolean(above && here && here.end > above.end && here.start > above.start)
  })
  check(3, jobs.length > 0 && outOfOrder === -1, {
    id: 'job-order',
    name: 'Latest job first',
    fix: 'Put your latest job first',
    why: 'Software and recruiters both take the first job for your current one.',
    field: jobs[outOfOrder] && fieldIds.block(jobs[outOfOrder].id, 'title'),
  })
  const undescribed = jobs.filter((job) => job.items.length === 0)
  check(5, jobs.length ? 1 - undescribed.length / jobs.length : 0, {
    id: 'job-details',
    name: 'Every job described',
    fix: 'Describe what you did in every job',
    why: 'Skills found inside a job count as skills you have used, for as long as the job lasted.',
    field: undescribed[0] && fieldIds.block(undescribed[0].id, 'title'),
  })

  /* ---------- Education ---------- */

  const education = ofKind('education')
  const studies = entriesOf(education)
  // TK-414, TK-416
  check(6, education.length > 0, {
    id: 'education',
    name: 'Education section',
    fix: 'Add your education',
    why: 'Recruiters can filter by degree, and software looks for it under this heading.',
    field: firstFieldOf('education'),
  })
  // TK-231, TK-232
  checkEach(3, studies, (study) => study.title !== '', 'title', {
    id: 'degrees',
    name: 'A degree for every school',
    fix: 'Name the degree you got at every school',
    why: 'Write it in full, such as “Bachelor of Science in Biology”.',
  })
  checkEach(3, studies, (study) => study.subtitle !== '', 'subtitle', {
    id: 'schools',
    name: 'A school for every degree',
    fix: 'Name the school of every degree',
    why: 'Degree and school are read as a pair.',
  })

  /* ---------- Skills ---------- */

  const skillSections = ofKind('skills')
  const skills = skillSections.flatMap((section) => section.blocks.filter(hasItems).flatMap((block) => block.items.map((item) => item.text)))
  check(5, skillSections.length > 0, {
    id: 'skills',
    name: 'Skills section',
    fix: 'Add your skills',
    why: 'Software copies them into your profile, where recruiters search.',
    field: firstFieldOf('skills'),
  })
  check(4, skills.length / ENOUGH_SKILLS, {
    id: 'skills-count',
    name: `At least ${ENOUGH_SKILLS} skills`,
    fix: `List at least ${ENOUGH_SKILLS} skills`,
    why: 'Name tools and methods one by one, the way job ads do.',
    field: firstFieldOf('skills'),
  })
  const work = searchable(
    entriesOf(ofKind('experience', 'projects', 'volunteering'))
      .flatMap((entry) => [entry.title, ...entry.items.map((item) => item.text)])
      .join('\n'),
  )
  const used = skills.filter((skill) => hasTerm(work, skill)).length
  check(4, skills.length ? used / Math.min(SKILLS_IN_USE, skills.length) : 0, {
    id: 'skills-used',
    name: 'Skills shown at work',
    fix: `Mention at least ${SKILLS_IN_USE} of your skills in your jobs`,
    why: 'Some systems give more weight to a skill they also find in a job.',
    field: jobs[0]?.items[0] && fieldIds.item(jobs[0].items[0].id),
  })

  /* ---------- Sections and text ---------- */

  // TK-325, TK-151
  const unknown = sections.filter((section) => !kinds.get(section.id))
  check(3, sections.length ? 1 - unknown.length / sections.length : 0, {
    id: 'headings',
    name: 'Familiar section titles',
    fix: unknown[0]?.title ? `Use a more common title than “${unknown[0].title}”` : 'Give every section a title',
    why: 'Software sorts your content by headings it knows, such as Experience, Projects or Certifications.',
    field: sectionField(unknown[0]),
  })
  // TK-323
  const repeated = sections.find((section, index) => {
    const kind = kinds.get(section.id)
    return kind && kind !== 'custom' && sections.findIndex((other) => kinds.get(other.id) === kind) < index
  })
  check(2, sections.length > 0 && !repeated, {
    id: 'repeated-sections',
    name: 'One section of each kind',
    fix: `Merge “${repeated?.title}” with the section above like it`,
    why: 'Some software reads only the first section of each kind.',
    field: sectionField(repeated),
  })
  check(3, wordCount(text) / ENOUGH_WORDS, {
    id: 'length',
    name: 'Enough text to search',
    fix: 'Write a little more about your work',
    why: 'Recruiters find you by the words in your resume, and there are few so far.',
  })
  check(3, text !== '' && !ODD_CHARACTERS.test(text) && !SPACED_LETTERS.test(text), {
    id: 'characters',
    name: 'Only plain characters',
    fix: 'Replace emojis, rating stars and s p a c e d letters with words',
    why: 'Software can drop them or turn them into nonsense. Write “Fluent” rather than ★★★★★.',
  })
  // Greenhouse: "graphics, photos, or word art".
  check(1, basics.photo === null, {
    id: 'photo',
    name: 'No photo',
    fix: 'Consider leaving out the photo',
    why: 'Pictures are among the things that can get in the way of reading a file. Keep it where it is customary.',
  })
  // TK-121 to TK-124
  check(1, text !== '' && !PERSONAL_DATA.test(text), {
    id: 'personal-data',
    name: 'No private details',
    fix: 'Remove your date of birth, marital status or document numbers',
    why: 'They aren’t needed to apply, and they stay in the system’s database.',
  })

  return { score: total(checks), checks }
}

/** Rounded, but 100 is only for a resume that passes everything. */
function total(checks: readonly AtsCheck[]): number {
  const possible = checks.reduce((sum, { points }) => sum + points, 0)
  const earned = checks.reduce((sum, check) => sum + check.points * check.earned, 0)
  const score = Math.round((earned / possible) * 100)
  return checks.some((check) => check.earned < 1) ? Math.min(score, 99) : score
}

/** The points a resume would gain by fixing a check. */
export const pointsLost = (check: AtsCheck): number => check.points * (1 - check.earned)

/**
 * What to fix, the most valuable first. While a whole section is missing,
 * what would go in it is part of adding it, not a list of separate problems.
 */
export function toImprove({ checks }: AtsReadiness): { check: AtsCheck; points: number }[] {
  const parts: Record<string, readonly string[]> = {
    experience: ['job-titles', 'job-companies', 'job-dates', 'job-months', 'job-order', 'job-details'],
    education: ['degrees', 'schools'],
    skills: ['skills-count', 'skills-used'],
  }
  const byId = new Map(checks.map((check) => [check.id, check]))
  const folded = new Set(
    Object.entries(parts).flatMap(([whole, ids]) => {
      const allLost = ids.every((id) => byId.get(id)?.earned === 0)
      return byId.get(whole)?.earned === 0 && allLost ? ids : []
    }),
  )
  return checks
    .filter((check) => check.earned < 1 && !folded.has(check.id))
    .map((check) => {
      const included = (parts[check.id] ?? []).filter((id) => folded.has(id)).map((id) => byId.get(id)!)
      return { check, points: [check, ...included].reduce((sum, one) => sum + pointsLost(one), 0) }
    })
    .sort((a, b) => b.points - a.points)
}
