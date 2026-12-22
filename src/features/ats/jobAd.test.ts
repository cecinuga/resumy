// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SAMPLE_JOB_AD } from '../../test/sampleJobAd'
import { readJobAd } from './jobAd'

const read = (text: string, title = '') => readJobAd({ title, text })
const labels = (list: readonly { label: string }[]) => list.map(({ label }) => label)

describe('readJobAd', () => {
  it('reads what the ad asks for', () => {
    const job = read(SAMPLE_JOB_AD)
    expect(job).toMatchObject({ title: 'Senior Frontend Engineer', years: 5, degree: 2 })
    expect(labels(job.languages)).toEqual(['English'])
    const required = job.skills.filter((skill) => skill.required)
    expect(labels(required)).toEqual(
      expect.arrayContaining(['JavaScript', 'TypeScript', 'React', 'HTML', 'CSS', 'REST API', 'GraphQL', 'Figma', 'Design systems', 'Storybook']),
    )
    expect(labels(job.skills.filter((skill) => !skill.required)).sort()).toEqual(['AWS', 'CI/CD', 'React Native'])
  })

  it('leaves out the company, the benefits and the place', () => {
    const found = labels(read(SAMPLE_JOB_AD).skills)
    for (const label of ['SAP', 'Docker', 'Kubernetes', 'Milan', 'Italy', 'Acme']) expect(found).not.toContain(label)
  })

  it('does not take "React Native" for React too', () => {
    expect(labels(read('Requirements\n- React Native').skills)).toEqual(['React Native'])
  })

  it('reads "is a plus" for that sentence only', () => {
    const { skills } = read('Requirements\nDocker is a plus. Python and SQL are needed daily.\nKnowledge of Terraform')
    expect(skills.map(({ label, required }) => [label, required])).toEqual(
      expect.arrayContaining([['Docker', false], ['Python', true], ['SQL', true], ['Terraform', true]]),
    )
  })

  it('picks up names that are not in the list of skills', () => {
    const found = labels(read('Requirements\n- Experience with Contentful and Algolia\n- Knowledge of HL7').skills)
    expect(found).toEqual(expect.arrayContaining(['Contentful', 'Algolia', 'HL7']))
  })

  it('reads an Italian ad', () => {
    const job = read(`Addetto/a contabilità
Azienda leader cerca un/una contabile per la sede di Torino.
Attività:
• Registrazione fatture e contabilità fornitori
Requisiti:
• Diploma di ragioneria o laurea in Economia
• Almeno 3 anni di esperienza nel ruolo
• Ottima conoscenza di SAP e del pacchetto Office
• Buona conoscenza della lingua inglese
Costituisce titolo preferenziale la conoscenza di Zucchetti.
Cosa offriamo:
Contratto a tempo determinato, CCNL Commercio, corso di Excel.`)
    // "Diploma or degree": a diploma will do.
    expect(job).toMatchObject({ title: 'Addetto/a contabilità', years: 3, degree: 1 })
    expect(labels(job.languages)).toEqual(['English'])
    expect(labels(job.skills)).toEqual(expect.arrayContaining(['Accounting', 'Accounts payable', 'SAP', 'Microsoft Office', 'Zucchetti']))
    for (const label of ['Torino', 'Economia', 'Microsoft Excel', 'CCNL']) expect(labels(job.skills)).not.toContain(label)
    expect(job.skills.find(({ label }) => label === 'Zucchetti')?.required).toBe(false)
  })

  it('reads a German ad without taking every noun for a skill', () => {
    const job = read(`Softwareentwickler (m/w/d) Java
Dein Profil
- Abgeschlossenes Studium der Informatik
- Mindestens 3 Jahre Erfahrung mit Java
- Gute Kenntnisse in SQL und Docker
- Fließend Deutsch und Englisch (C1)
Von Vorteil
- Kubernetes
Wir bieten
- 30 Tage Urlaub, SAP Schulungen`)
    expect(job).toMatchObject({ title: 'Softwareentwickler (m/w/d) Java', years: 3, degree: 2 })
    expect(labels(job.skills).sort()).toEqual(['Docker', 'Java', 'Kubernetes', 'SQL'])
    expect(labels(job.languages)).toEqual(['English', 'German'])
  })

  it('reads a Spanish ad', () => {
    const job = read(`Técnico de marketing digital
Sobre nosotros
Somos una empresa con 25 años de experiencia en logística.
Funciones
- Gestión de campañas en Google Ads y Meta Ads
- Análisis de datos con Google Analytics
Requisitos
- Licenciatura en Marketing
- Mínimo 2 años de experiencia en un puesto similar
- Nivel alto de inglés
Se valorará
- Conocimientos de HubSpot
Qué ofrecemos
- Formación en Salesforce`)
    expect(job).toMatchObject({ title: 'Técnico de marketing digital', years: 2, degree: 2 })
    expect(labels(job.languages)).toEqual(['English'])
    expect(labels(job.skills)).toEqual(expect.arrayContaining(['Google Ads', 'Meta Ads', 'Data analysis', 'Google Analytics', 'HubSpot']))
    for (const label of ['Salesforce', 'Logistics']) expect(labels(job.skills)).not.toContain(label)
    expect(job.skills.find(({ label }) => label === 'HubSpot')?.required).toBe(false)
  })

  it('reads a French ad', () => {
    const job = read(`Développeur PHP / Symfony
Qui sommes-nous
Une agence qui travaille avec SAP depuis 20 ans.
Vos missions
- Développer des API REST avec Symfony et MySQL
Profil recherché
- Bac +5 en informatique ou équivalent en école d'ingénieur
- 3 ans d'expérience minimum
- Anglais courant
- La maîtrise de Docker serait un atout
Nous offrons
- Télétravail, formation AWS`)
    expect(job).toMatchObject({ title: 'Développeur PHP / Symfony', years: 3 })
    expect(labels(job.languages)).toEqual(['English'])
    expect(labels(job.skills)).toEqual(expect.arrayContaining(['PHP', 'Symfony', 'MySQL', 'Docker']))
    for (const label of ['SAP', 'AWS']) expect(labels(job.skills)).not.toContain(label)
    expect(job.skills.find(({ label }) => label === 'Docker')?.required).toBe(false)
  })

  it('does not ask for a degree when equivalent experience will do', () => {
    expect(read('Requirements\n- Bachelor’s degree or equivalent practical experience').degree).toBeNull()
  })

  it('prefers the title typed by the person', () => {
    expect(read(SAMPLE_JOB_AD, 'Web Developer').title).toBe('Web Developer')
  })

  it('stays quick on a hostile text', () => {
    const start = performance.now()
    read('with Foo, '.repeat(5000))
    read('A.'.repeat(20_000))
    expect(performance.now() - start).toBeLessThan(2000)
  })
})
