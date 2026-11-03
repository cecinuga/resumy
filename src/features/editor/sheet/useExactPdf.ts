import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useState } from 'react'
import type { Resume } from '../../resume/model/types'

/** After the last change, how long the preview waits before making the PDF again. */
const QUIET_MS = 600

export interface ExactPdf {
  pdf: PDFDocumentProxy
  /** The resume it shows. */
  resume: Resume
  /** Frees the memory pdf.js holds for it. */
  close: () => void
}

/**
 * The PDF itself, as the download will be, made again a moment after each
 * change while `enabled`. Null until the first one is ready, and when the
 * engine that makes it can't be loaded (`failed`).
 */
export function useExactPdf(resume: Resume, enabled: boolean): { exact: ExactPdf | null; failed: boolean } {
  const [exact, setExact] = useState<ExactPdf | null>(null)
  const [failed, setFailed] = useState(false)
  const shown = exact?.resume

  useEffect(() => {
    if (!enabled || shown === resume) return
    let cancelled = false
    const timer = window.setTimeout(
      async () => {
        try {
          const [{ compileResume }, { getDocument }] = await Promise.all([import('../../latex/compileResume'), import('../../../lib/pdfjs')])
          const data = await compileResume(resume, { kind: 'preview' })
          const task = getDocument({ data })
          const close = () => void task.destroy()
          const pdf = await task.promise
          if (cancelled) {
            close()
            return
          }
          setExact({ pdf, resume, close })
          setFailed(false)
        } catch (error) {
          // A newer change took this one's place.
          if (cancelled || (error instanceof Error && error.name === 'SupersededError')) return
          if (!(error instanceof Error && error.name === 'LatexUnavailableError')) console.error(error)
          setFailed(true)
        }
      },
      shown ? QUIET_MS : 0,
    )
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [resume, enabled, shown])

  // A PDF that is no longer shown frees its memory.
  useEffect(() => () => exact?.close(), [exact])

  return { exact, failed }
}
