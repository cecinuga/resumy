/** A score in words, so its meaning never rests on a number or a color alone. */

export function readinessLevel(score: number): { name: string; meaning: string } {
  if (score === 100) return { name: 'Excellent', meaning: 'Hiring software should find everything it looks for.' }
  if (score >= 90) return { name: 'Excellent', meaning: 'Hiring software should find nearly everything it looks for.' }
  if (score >= 75) return { name: 'Good', meaning: 'Hiring software can read most of it. A few details are missing.' }
  if (score >= 50) return { name: 'Fair', meaning: 'Hiring software would miss some of your information.' }
  return { name: 'Incomplete', meaning: 'Hiring software would miss a lot of your information.' }
}

export function matchLevel(score: number): string {
  if (score >= 80) return 'Strong match'
  if (score >= 60) return 'Good match'
  if (score >= 40) return 'Partial match'
  return 'Limited match'
}
