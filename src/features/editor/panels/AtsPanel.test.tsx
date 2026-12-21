import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../components/Toast/ToastProvider'
import { SAMPLE_JOB_AD } from '../../../test/sampleJobAd'
import { sampleResume } from '../../../test/sampleResume'
import { scanPdf } from '../../ats/scanPdf'
import { createEmptyResume } from '../../resume/model/factories'
import type { Resume } from '../../resume/model/types'
import { ResumeProvider } from '../../resume/state/ResumeProvider'
import EditorPage from '../EditorPage'

vi.mock('../../ats/scanPdf', () => ({ scanPdf: vi.fn() }))

const openPanel = async (resume: Resume) => {
  localStorage.setItem('resumy:draft', JSON.stringify({ savedAt: Date.now(), resume }))
  const view = render(
    <ToastProvider>
      <ResumeProvider>
        <EditorPage />
      </ResumeProvider>
    </ToastProvider>,
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /ATS score/ }))
  return { user, view }
}

const region = (name: string) => screen.getByRole('region', { name })
const scoreOf = (name: string) => Number(screen.getByRole('meter', { name }).getAttribute('aria-valuenow'))

describe('ATS score', { timeout: 15_000 }, () => {
  beforeEach(() => vi.mocked(scanPdf).mockReset())

  it('shows the score in the toolbar and what to fix, and leads to the field', async () => {
    const resume = sampleResume()
    resume.basics.phone = ''
    const { user } = await openPanel(resume)
    const before = scoreOf('ATS readability score')
    expect(screen.getByRole('button', { name: `ATS score: ${before} of 100` })).toBeInTheDocument()

    await user.click(within(region('Readability')).getByRole('button', { name: 'Show me: Add a phone number' }))
    await act(() => new Promise((resolve) => window.requestAnimationFrame(resolve)))
    expect(screen.getByRole('textbox', { name: 'Phone' })).toHaveFocus()
    await user.keyboard('+39 333 123 4567')
    expect(screen.getByRole('button', { name: `ATS score: ${before + 5} of 100` })).toBeInTheDocument()
  })

  it('has no score for an empty resume', async () => {
    await openPanel(createEmptyResume(sampleResume().design))
    expect(screen.getByRole('button', { name: 'ATS score' })).toBeInTheDocument()
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
    expect(screen.getByText(/Your score appears here as you write/)).toBeInTheDocument()
  })

  it('compares the resume with a job ad, and adds or ignores missing skills', async () => {
    const { user, view } = await openPanel(sampleResume())
    await user.click(screen.getByRole('textbox', { name: 'Job ad' }))
    await user.paste(SAMPLE_JOB_AD)
    const first = scoreOf('Job match score')
    expect(screen.getByRole('textbox', { name: 'Job title' })).toHaveAttribute('placeholder', 'Senior Frontend Engineer')

    await user.click(screen.getByRole('button', { name: 'Add GraphQL to your skills' }))
    const second = scoreOf('Job match score')
    expect(second).toBeGreaterThan(first)
    expect(screen.getByText('Added “GraphQL” to Tools.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add GraphQL to your skills' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Figma isn’t relevant' }))
    expect(scoreOf('Job match score')).toBeGreaterThan(second)
    await user.click(screen.getByRole('button', { name: 'Bring back 1 ignored' }))
    expect(scoreOf('Job match score')).toBe(second)

    // The ad is kept in this browser until it is cleared.
    view.unmount()
    expect(JSON.parse(localStorage.getItem('resumy:job')!)).toMatchObject({ text: SAMPLE_JOB_AD, ignored: [] })
    await openPanel(sampleResume())
    expect(screen.getByRole('textbox', { name: 'Job ad' })).toHaveValue(SAMPLE_JOB_AD)
    await user.click(screen.getByRole('button', { name: 'Clear this job' }))
    expect(localStorage.getItem('resumy:job')).toBeNull()
  })

  it('says so when a text has nothing to compare', async () => {
    const { user } = await openPanel(sampleResume())
    await user.type(screen.getByRole('textbox', { name: 'Job ad' }), 'Hello')
    expect(within(region('Job match')).getByRole('status')).toHaveTextContent('nothing to compare')
  })

  it('scans the PDF and lists what was not read', async () => {
    const { user } = await openPanel(sampleResume())
    vi.mocked(scanPdf).mockResolvedValueOnce({ total: 40, lost: [{ label: 'Phone', value: '+39 333', field: 'basics:phone' }] })
    await user.click(screen.getByRole('button', { name: 'Scan my PDF' }))
    expect(await screen.findByText('39 of 40 details were read correctly.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show me: Phone' })).toBeInTheDocument()

    vi.mocked(scanPdf).mockRejectedValueOnce(new Error('offline'))
    await user.click(screen.getByRole('button', { name: 'Scan again' }))
    expect(await screen.findByText(/The scan didn’t work/)).toBeInTheDocument()
  })
})
