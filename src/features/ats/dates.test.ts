// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { monthsCovered, parsePeriod } from './dates'

const today = new Date(2026, 11, 21)
const months = (text: string) => {
  const period = parsePeriod(text, today)
  return period && period.end - period.start
}

describe('parsePeriod', () => {
  it.each([
    ['Jan 2020 – Dec 2020', 12],
    ['January 2020 to March 2020', 3],
    ['03/2018 - 06/2020', 28],
    ['2018-03 – 2020-06', 28],
    ['Gennaio 2021 – Marzo 2021', 3],
    ['Ene 2021 - Mar 2021', 3],
    ['Janv. 2021 – Juin 2021', 6],
    ['Juli 2021 – Okt 2021', 4],
    ['Nov 2026 – Present', 2],
    ['Nov 2026 – oggi', 2],
    ['Since Nov 2026', 2],
    ['2015 – 2017', 24],
  ])('reads "%s"', (text, expected) => {
    expect(months(text)).toBe(expected)
  })

  it('knows when the months are missing', () => {
    expect(parsePeriod('2015 – 2017', today)?.exact).toBe(false)
    expect(parsePeriod('Mar 2021 – Present', today)).toMatchObject({ exact: true, current: true })
  })

  it.each(['', '2019', 'June 2019', 'Summer internship', 'Jun 2020 – Jan 2019'])('has no period for "%s"', (text) => {
    expect(parsePeriod(text, today)).toBeNull()
  })
})

describe('monthsCovered', () => {
  it('counts months with two jobs once, and skips gaps', () => {
    const periods = ['Jan 2020 – Dec 2020', 'Jul 2020 – Jun 2021', 'Jan 2023 – Feb 2023'].map((text) => parsePeriod(text, today)!)
    expect(monthsCovered(periods)).toBe(18 + 2)
    expect(monthsCovered([])).toBe(0)
  })
})
