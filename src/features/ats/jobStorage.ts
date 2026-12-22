import { storage } from '../../lib/storage'
import type { JobAd } from './jobAd'

const JOB_KEY = 'resumy:job'

/** The job being applied for, kept in this browser next to the draft. */
export interface TargetJob extends JobAd {
  /** Skills the person marked as not relevant. */
  ignored: string[]
}

export const NO_JOB: TargetJob = { title: '', text: '', ignored: [] }

export function loadJob(): TargetJob {
  try {
    const stored = JSON.parse(storage.get(JOB_KEY) ?? 'null') as Partial<TargetJob> | null
    if (typeof stored?.title !== 'string' || typeof stored.text !== 'string') return NO_JOB
    const ignored = Array.isArray(stored.ignored) ? stored.ignored.filter((label) => typeof label === 'string') : []
    return { title: stored.title, text: stored.text, ignored }
  } catch {
    return NO_JOB
  }
}

export function saveJob(job: TargetJob): void {
  if (job.title || job.text) storage.set(JOB_KEY, JSON.stringify(job))
  else storage.remove(JOB_KEY)
}
