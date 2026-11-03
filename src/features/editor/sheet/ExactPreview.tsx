import { useEffect, useRef } from 'react'
import type { ResolvedDesign } from '../../resume/design/resolve'
import { ResumePreview } from './ResumePreview'
import styles from './Sheet.module.css'
import type { ExactPdf } from './useExactPdf'

const PT_TO_PX = 4 / 3

interface ExactPreviewProps {
  exact: ExactPdf
  design: ResolvedDesign
  /** Whether a newer version of the resume is on its way. */
  updating: boolean
}

/** The PDF's pages, drawn as they print, at the width of the paper or of the screen. */
export function ExactPreview({ exact, design, updating }: ExactPreviewProps) {
  const pages = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    const draw = async () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const canvases: HTMLCanvasElement[] = []
      for (let number = 1; number <= exact.pdf.numPages; number += 1) {
        const page = await exact.pdf.getPage(number)
        const viewport = page.getViewport({ scale: PT_TO_PX * ratio })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        canvas.className = styles.pdfPage ?? ''
        await page.render({ canvas, viewport }).promise
        page.cleanup()
        if (cancelled) return
        canvases.push(canvas)
      }
      // All pages at once, so the preview never shows half of the new version.
      pages.current?.replaceChildren(...canvases)
    }
    draw().catch((error: unknown) => {
      if (!cancelled) console.error(error)
    })
    return () => {
      cancelled = true
    }
  }, [exact])

  return (
    <div className={styles.exact} style={{ maxWidth: design.paper.width * PT_TO_PX }} data-updating={updating || undefined}>
      <div ref={pages} className={styles.pdfPages} aria-hidden />
      {/* Screen readers get the text of the pages, which are pictures. */}
      <article className="visually-hidden" aria-label="Resume">
        <ResumePreview resume={exact.resume} design={design} />
      </article>
    </div>
  )
}
