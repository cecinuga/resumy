import { Check, ChevronRight, CircleAlert, Plus, ScanText, X } from 'lucide-react'
import { memo, useDeferredValue, useId, useMemo, useState } from 'react'
import { Button } from '../../../components/Button/Button'
import { useToast } from '../../../components/Toast/toast'
import { MAX_AD_LENGTH, readJobAd, type Keyword } from '../../ats/jobAd'
import { matchJob, type Criterion, type JobMatch } from '../../ats/jobMatch'
import { NO_JOB, type TargetJob } from '../../ats/jobStorage'
import { matchLevel, readinessLevel } from '../../ats/levels'
import { scoreReadiness, toImprove, type AtsReadiness } from '../../ats/readiness'
import type { ReadBack } from '../../ats/readBack'
import { scanPdf } from '../../ats/scanPdf'
import { matchHeading } from '../../import/headings'
import { createItem, createSection, createTagsBlock } from '../../resume/model/factories'
import { isResumeEmpty } from '../../resume/model/inspect'
import type { Resume, TagsBlock } from '../../resume/model/types'
import { useResumeActions } from '../../resume/state/context'
import styles from './AtsPanel.module.css'
import panelStyles from './Panels.module.css'

interface AtsPanelProps {
  resume: Resume
  job: TargetJob
  onJobChange: (job: TargetJob) => void
  /** Brings a field of the sheet into view, ready to edit. */
  onShowField: (field: string) => void
}

/** The ATS score: how well hiring software reads the resume, and how well it matches a job. */
export const AtsPanel = memo(function AtsPanel({ resume, job, onJobChange, onShowField }: AtsPanelProps) {
  // The score may trail typing a little; it never holds up a keystroke.
  const scored = useDeferredValue(resume)
  const readiness = useMemo(() => scoreReadiness(scored), [scored])

  return (
    <div className={panelStyles.panel}>
      {isResumeEmpty(scored) ? (
        <p className={panelStyles.hint}>
          Your score appears here as you write. It shows how completely applicant tracking systems (ATS), the software
          companies receive applications with, can read your resume.
        </p>
      ) : (
        <>
          <Readiness readiness={readiness} onShowField={onShowField} />
          <PdfScan resume={resume} onShowField={onShowField} />
        </>
      )}
      <JobSection resume={scored} job={job} onJobChange={onJobChange} />
      <HowItWorks />
    </div>
  )
})

/* ---------- Score ---------- */

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className={styles.meter} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
      <span style={{ width: `${value}%` }} />
    </div>
  )
}

function ScoreHeader({ label, score, level }: { label: string; score: number; level: string }) {
  return (
    <div className={styles.score}>
      <p className={styles.scoreLine}>
        <span className={styles.scoreValue}>{score}</span>
        <span className={styles.scoreMax}>/ 100</span>
        <span className={styles.scoreLevel}>{level}</span>
      </p>
      <Meter label={label} value={score} />
    </div>
  )
}

const formatPoints = (points: number) => {
  const rounded = Math.max(1, Math.round(points))
  return `+${rounded} ${rounded === 1 ? 'point' : 'points'}`
}

function Readiness({ readiness, onShowField }: { readiness: AtsReadiness; onShowField: (field: string) => void }) {
  const improvements = toImprove(readiness)
  const passed = readiness.checks.filter((check) => check.earned === 1)
  const level = readinessLevel(readiness.score)

  return (
    <section className={panelStyles.fieldset} aria-label="Readability">
      <ScoreHeader label="ATS readability score" score={readiness.score} level={level.name} />
      <p className={panelStyles.hint}>{level.meaning}</p>
      {improvements.length > 0 && (
        <>
          <h3 className={styles.title}>What to improve</h3>
          <ul className={styles.list}>
            {improvements.map(({ check, points }) => (
              <li key={check.id} className={styles.improvement}>
                <div className={styles.improvementTop}>
                  <p className={styles.fix}>{check.fix}</p>
                  <span className={styles.points}>{formatPoints(points)}</span>
                </div>
                <p className={panelStyles.hint}>{check.why}</p>
                {check.field && (
                  <ShowButton label={check.fix} onClick={() => onShowField(check.field!)} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {passed.length > 0 && (
        <details className={styles.details}>
          <summary>
            <ChevronRight aria-hidden />
            {passed.length === 1 ? '1 check passed' : `${passed.length} checks passed`}
          </summary>
          <ul className={styles.passed}>
            {passed.map((check) => (
              <li key={check.id}>
                <Check aria-hidden />
                {check.name}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function ShowButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.show} onClick={onClick} aria-label={`Show me: ${label}`}>
      Show me
    </button>
  )
}

/* ---------- Scan of the PDF ---------- */

/** How many lost details are listed; more than that and the first ones tell the story. */
const SHOWN_LOST = 8

function PdfScan({ resume, onShowField }: { resume: Resume; onShowField: (field: string) => void }) {
  const [state, setState] = useState<{ status: 'idle' | 'scanning' | 'failed' } | { status: 'done'; resume: Resume; result: ReadBack }>({
    status: 'idle',
  })

  const scan = async () => {
    setState({ status: 'scanning' })
    try {
      setState({ status: 'done', resume, result: await scanPdf(resume) })
    } catch {
      setState({ status: 'failed' })
    }
  }

  return (
    <section className={panelStyles.fieldset} aria-label="PDF scan">
      <h3 className={styles.title}>Test your PDF</h3>
      <p className={panelStyles.hint}>
        Makes your PDF, reads it back from the page as hiring software does, and checks that every detail lands in the right
        field.
      </p>
      <div>
        <Button size="sm" icon={ScanText} loading={state.status === 'scanning'} onClick={scan}>
          {state.status === 'done' ? 'Scan again' : 'Scan my PDF'}
        </Button>
      </div>
      <div role="status" className={styles.scanResult}>
        {state.status === 'failed' && (
          <p className={panelStyles.warning}>
            <CircleAlert aria-hidden />
            The scan didn’t work. Check your internet connection and try again.
          </p>
        )}
        {state.status === 'done' && <ScanResult result={state.result} outdated={state.resume !== resume} onShowField={onShowField} />}
      </div>
    </section>
  )
}

function ScanResult({ result, outdated, onShowField }: { result: ReadBack; outdated: boolean; onShowField: (field: string) => void }) {
  const { total, lost } = result
  return (
    <>
      <p className={lost.length ? panelStyles.warning : styles.good}>
        {lost.length ? <CircleAlert aria-hidden /> : <Check aria-hidden />}
        <span>
          {lost.length ? `${total - lost.length} of ${total} details were read correctly.` : `All ${total} details were read correctly.`}
          {outdated && ' You’ve made changes since this scan.'}
        </span>
      </p>
      {lost.length > 0 && (
        <ul className={styles.list}>
          {lost.slice(0, SHOWN_LOST).map((detail) => (
            <li key={detail.field} className={styles.lost}>
              <p>
                <span className={styles.lostLabel}>{detail.label}</span> {detail.value}
              </p>
              <ShowButton label={detail.label} onClick={() => onShowField(detail.field)} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/* ---------- Job match ---------- */

const CRITERION_NAMES: Record<Criterion, string> = {
  skills: 'Skills',
  title: 'Job title',
  years: 'Experience',
  degree: 'Education',
  languages: 'Languages',
}

function JobSection({ resume, job, onJobChange }: { resume: Resume; job: TargetJob; onJobChange: (job: TargetJob) => void }) {
  const titleId = useId()
  const textId = useId()
  // Reading a long ad may trail typing in it too.
  const ad = useDeferredValue(job)
  const { title, text } = ad
  const requirements = useMemo(() => (text.trim() ? readJobAd({ title, text }) : null), [title, text])
  const match = useMemo(
    () =>
      requirements && matchJob(resume, { ...requirements, skills: requirements.skills.filter(({ label }) => !ad.ignored.includes(label)) }),
    [resume, requirements, ad.ignored],
  )

  return (
    <section className={panelStyles.fieldset} aria-label="Job match">
      <h3 className={styles.title}>Match a job</h3>
      <p className={panelStyles.hint}>
        Systems that rank candidates compare them with one job at a time. Paste the ad to see how you match. It stays in this
        browser.
      </p>
      <label className={styles.field} htmlFor={titleId}>
        Job title
        <input
          id={titleId}
          type="text"
          value={job.title}
          maxLength={200}
          placeholder={requirements?.title || 'Taken from the ad'}
          onChange={(event) => onJobChange({ ...job, title: event.target.value })}
        />
      </label>
      <label className={styles.field} htmlFor={textId}>
        Job ad
        <textarea
          id={textId}
          rows={6}
          value={job.text}
          maxLength={MAX_AD_LENGTH}
          placeholder="Paste the whole ad here"
          onChange={(event) => onJobChange({ ...job, text: event.target.value })}
        />
      </label>
      {requirements && !match && (
        <p className={panelStyles.warning} role="status">
          <CircleAlert aria-hidden />
          There’s nothing to compare in this text yet. Paste the part of the ad with the requirements.
        </p>
      )}
      {match && <MatchResult match={match} resume={resume} job={job} onJobChange={onJobChange} />}
      {(job.title || job.text) && (
        <div>
          <Button variant="quiet" size="sm" icon={X} onClick={() => onJobChange(NO_JOB)}>
            Clear this job
          </Button>
        </div>
      )}
    </section>
  )
}

function MatchResult({ match, resume, job, onJobChange }: { match: JobMatch; resume: Resume; job: TargetJob; onJobChange: (job: TargetJob) => void }) {
  const required = match.missing.filter((skill) => skill.required)
  const preferred = match.missing.filter((skill) => !skill.required)
  const addSkill = useAddSkill(resume)
  const ignore = (skill: Keyword) => onJobChange({ ...job, ignored: [...job.ignored, skill.label] })

  return (
    <>
      <ScoreHeader label="Job match score" score={match.score} level={matchLevel(match.score)} />
      <ul className={styles.criteria}>
        {match.criteria.map(({ id, met, weight, detail }) => (
          <li key={id}>
            <p className={styles.criterionTop}>
              <span className={styles.criterionName}>{CRITERION_NAMES[id]}</span>
              <span>
                {Math.round(met * 100)}%<span className={styles.weight}> · counts {weight}%</span>
              </span>
            </p>
            <Meter label={CRITERION_NAMES[id]} value={Math.round(met * 100)} />
            <p className={panelStyles.hint}>{detail}</p>
          </li>
        ))}
      </ul>
      {match.missing.length > 0 && (
        <p className={panelStyles.hint}>
          Skills from the ad that aren’t in your resume. Add only the ones you really have: you’ll be asked about them.
        </p>
      )}
      <MissingSkills title="Missing, asked for" skills={required} onAdd={addSkill} onIgnore={ignore} />
      <MissingSkills title="Missing, nice to have" skills={preferred} onAdd={addSkill} onIgnore={ignore} />
      {job.ignored.length > 0 && (
        <div>
          <Button variant="quiet" size="sm" onClick={() => onJobChange({ ...job, ignored: [] })}>
            {`Bring back ${job.ignored.length} ignored`}
          </Button>
        </div>
      )}
      {match.found.length > 0 && (
        <details className={styles.details}>
          <summary>
            <ChevronRight aria-hidden />
            {match.found.length === 1 ? '1 skill found' : `${match.found.length} skills found`}
          </summary>
          <ul className={styles.passed}>
            {match.found.map(({ label }) => (
              <li key={label}>
                <Check aria-hidden />
                {label}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

interface MissingSkillsProps {
  title: string
  skills: readonly Keyword[]
  onAdd: (label: string) => void
  onIgnore: (skill: Keyword) => void
}

function MissingSkills({ title, skills, onAdd, onIgnore }: MissingSkillsProps) {
  const headingId = useId()
  if (!skills.length) return null
  return (
    <div className={styles.missing}>
      <h4 id={headingId} className={styles.subtitle}>
        {title}
      </h4>
      <ul className={styles.chips} aria-labelledby={headingId}>
        {skills.map((skill) => (
          <li key={skill.label} className={styles.chip}>
            <button type="button" onClick={() => onAdd(skill.label)} aria-label={`Add ${skill.label} to your skills`} title="Add to your skills">
              <Plus aria-hidden />
              {skill.label}
            </button>
            <button type="button" onClick={() => onIgnore(skill)} aria-label={`${skill.label} isn’t relevant`} title="Not relevant: leave it out of the score">
              <X aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Adds a skill to the Skills section: to its unnamed group, or else the last one. */
function useAddSkill(resume: Resume) {
  const { dispatch } = useResumeActions()
  const toast = useToast()
  return (label: string) => {
    const section = resume.sections.find(({ hidden, title }) => !hidden && matchHeading(title) === 'skills')
    const groups = (section?.blocks ?? []).filter((block): block is TagsBlock => block.type === 'tags')
    const group = groups.find((block) => !block.label.trim()) ?? groups.at(-1)
    if (group) {
      const item = createItem(label)
      dispatch({ type: 'item/addMany', blockId: group.id, items: [item] })
      toast({
        message: `Added “${label}” to ${group.label.trim() || section!.title.trim()}.`,
        action: { label: 'Undo', onClick: () => dispatch({ type: 'item/remove', blockId: group.id, id: item.id }) },
      })
      return
    }
    const block = createTagsBlock('', [label])
    const added = createSection('Skills', [block])
    if (section) dispatch({ type: 'block/add', sectionId: section.id, block })
    else dispatch({ type: 'section/add', section: added })
    toast({
      message: `Added “${label}” to your skills.`,
      action: {
        label: 'Undo',
        onClick: () => dispatch(section ? { type: 'block/remove', id: block.id } : { type: 'section/remove', id: added.id }),
      },
    })
  }
}

/* ---------- What the numbers are ---------- */

function HowItWorks() {
  return (
    <details className={styles.details}>
      <summary>
        <ChevronRight aria-hidden />
        What this score is, and isn’t
      </summary>
      <div className={styles.about}>
        <p>
          Recruiters don’t see this number. There is no ATS score that all companies share: every system reads and ranks in its
          own way, and many don’t rank at all.
        </p>
        <p>
          The first score checks what makers of hiring software say their systems need to read a resume, such as{' '}
          <a href="https://developer.textkernel.com/tx-platform/v10/resume-parser/overview/parser-output" target="_blank" rel="noreferrer">
            Textkernel
          </a>{' '}
          and{' '}
          <a href="https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse" target="_blank" rel="noreferrer">
            Greenhouse
          </a>
          .
        </p>
        <p>
          The job match compares the same things as{' '}
          <a href="https://support.greenhouse.io/hc/en-us/articles/41396009937307-Talent-Matching" target="_blank" rel="noreferrer">
            systems that do rank
          </a>
          : skills, titles, years, education and languages. How much each one counts is our choice, and companies set their own.
        </p>
        <p>Neither score judges how well you write. A person will.</p>
      </div>
    </details>
  )
}
