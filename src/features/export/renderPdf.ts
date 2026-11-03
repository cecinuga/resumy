import { compileResume } from '../latex/compileResume'
import { embedResume } from '../resume/model/embed'
import type { Resume } from '../resume/model/types'

/**
 * Renders the resume to a PDF blob through LaTeX (see features/latex), with
 * the resume itself stored inside so that uploading the PDF again restores
 * it exactly. Loaded on demand, like the TeX engine it uses.
 */
export async function renderResumePdf(resume: Resume): Promise<Blob> {
  const bytes = await embedResume(await compileResume(resume), resume)
  return new Blob([bytes], { type: 'application/pdf' })
}
