import type { Resume } from '../resume/model/types'
import { compareReadBack, type ReadBack } from './readBack'

/**
 * Makes the PDF the person would download and reads it as hiring software
 * does: from the text on its pages alone, without the copy of the resume
 * that Resumy stores inside its own PDFs. Everything heavy is loaded on
 * demand, and nothing leaves the browser.
 */
export async function scanPdf(resume: Resume): Promise<ReadBack> {
  const [{ renderResumePdf }, { readPdfLines }, { parseResume }] = await Promise.all([
    import('../export/renderPdf'),
    import('../import/pdfText'),
    import('../import/parseResume'),
  ])
  const pdf = await renderResumePdf(resume)
  const lines = await readPdfLines(new Uint8Array(await pdf.arrayBuffer()))
  return compareReadBack(resume, parseResume(lines, resume.design))
}
