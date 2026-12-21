import { Gauge } from 'lucide-react'
import { memo, useDeferredValue, useMemo } from 'react'
import { scoreReadiness } from '../../ats/readiness'
import { isResumeEmpty } from '../../resume/model/inspect'
import type { Resume } from '../../resume/model/types'
import styles from './AtsPanel.module.css'

/** The ATS score in place of an icon, always in view next to the tools. */
export const AtsBadge = memo(function AtsBadge({ resume }: { resume: Resume }) {
  const scored = useDeferredValue(resume)
  const score = useMemo(() => (isResumeEmpty(scored) ? null : scoreReadiness(scored).score), [scored])
  return (
    <>
      {score === null ? (
        <Gauge aria-hidden />
      ) : (
        <span className={styles.badge} aria-hidden>
          {score}
        </span>
      )}
      <span>
        ATS score
        {score !== null && <span className="visually-hidden">: {score} of 100</span>}
      </span>
    </>
  )
})
