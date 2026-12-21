import type { SectionPresetId } from '../resume/model/sectionPresets'

/** A section type, or 'contact' for blocks of contact details that belong in the header. */
export type HeadingKind = SectionPresetId | 'contact'

/**
 * Section headings found in real resumes, by section type, in English,
 * Italian, Spanish, French and German. Matching ignores case, accents and
 * punctuation.
 */
const HEADING_ALIASES: Record<HeadingKind, readonly string[]> = {
  summary: [
    'summary', 'professional summary', 'career summary', 'executive summary', 'profile', 'professional profile',
    'personal profile', 'about', 'about me', 'objective', 'career objective', 'personal statement', 'overview',
    'profilo', 'profilo professionale', 'profilo personale', 'sommario', 'chi sono', 'presentazione', 'obiettivo',
    'obiettivi', 'obiettivo professionale', 'resumen', 'resumen profesional', 'perfil', 'perfil profesional',
    'sobre mi', 'acerca de mi', 'profil', 'profil professionnel', 'a propos', 'a propos de moi',
    'uber mich', 'kurzprofil', 'zusammenfassung', 'objetivo', 'objetivo profesional', 'objectif', 'objectif professionnel', 'ziel', 'berufsziel',
    'extracto', 'resume professionnel',
  ],
  experience: [
    'experience', 'experiences', 'work experience', 'professional experience', 'relevant experience',
    'employment', 'employment history', 'work history', 'career history', 'career', 'professional background',
    'esperienza', 'esperienze', 'esperienza lavorativa', 'esperienze lavorative', 'esperienza professionale',
    'esperienze professionali', 'percorso professionale', 'experiencia', 'experiencia laboral',
    'experiencia profesional', 'experience professionnelle', 'experiences professionnelles', 'parcours professionnel',
    'berufserfahrung', 'berufspraxis', 'erfahrung', 'beruflicher werdegang', 'werdegang', 'trayectoria profesional', 'trayectoria',
    'parcours', 'carriere',
  ],
  education: [
    'education', 'academic background', 'education and training', 'training and education', 'academic history',
    'qualifications', 'academic qualifications', 'studies', 'istruzione', 'formazione', 'istruzione e formazione',
    'formazione accademica', 'percorso di studi', 'titoli di studio', 'studi', 'educacion', 'formacion',
    'formacion academica', 'estudios', 'formation', 'etudes', 'parcours academique', 'ausbildung', 'bildung',
    'bildungsweg', 'studium', 'akademischer werdegang', 'schulbildung', 'cursus', 'diplomes', 'educacion y formacion', 'formations',
  ],
  skills: [
    'skills', 'technical skills', 'key skills', 'core skills', 'core competencies', 'competencies', 'competences',
    'skills and abilities', 'skills and tools', 'skills and competencies', 'hard skills', 'soft skills', 'tools',
    'technologies', 'tech stack', 'technical expertise', 'expertise', 'areas of expertise', 'abilities',
    'competenze', 'competenze tecniche', 'competenze professionali', 'competenze digitali', 'competenze trasversali',
    'competenze informatiche', 'capacita e competenze', 'abilita', 'conoscenze', 'conoscenze informatiche',
    'habilidades', 'competencias', 'conocimientos', 'aptitudes', 'competences techniques', 'savoir faire',
    'kenntnisse', 'fahigkeiten', 'kompetenzen', 'it kenntnisse', 'fachkenntnisse', 'outils', 'logiciels', 'herramientas', 'destrezas',
  ],
  projects: [
    'projects', 'personal projects', 'selected projects', 'side projects', 'key projects', 'academic projects',
    'portfolio', 'progetti', 'progetti personali', 'proyectos', 'projets', 'projekte',
  ],
  certifications: [
    'certifications', 'certification', 'certificates', 'licenses', 'licenses and certifications',
    'licenses certifications', 'courses', 'courses and certifications', 'training', 'certificazioni',
    'certificati', 'corsi', 'corsi di formazione', 'corsi e certificazioni', 'certificaciones', 'cursos',
    'certificados', 'certificats', 'formations complementaires', 'zertifikate', 'zertifizierungen', 'weiterbildung', 'weiterbildungen',
  ],
  languages: [
    'languages', 'language skills', 'language', 'lingue', 'lingue straniere', 'conoscenze linguistiche',
    'competenze linguistiche', 'idiomas', 'langues', 'competences linguistiques', 'sprachen', 'sprachkenntnisse',
  ],
  volunteering: [
    'volunteering', 'volunteer experience', 'volunteer work', 'volunteer', 'community involvement', 'volontariato',
    'esperienze di volontariato', 'voluntariado', 'benevolat', 'ehrenamt', 'ehrenamtliches engagement',
  ],
  awards: [
    'awards', 'honors', 'honours', 'achievements', 'awards and honors', 'awards and achievements', 'honors and awards',
    'accomplishments', 'premi', 'riconoscimenti', 'premi e riconoscimenti', 'risultati', 'premios', 'logros',
    'distinctions', 'prix', 'auszeichnungen',
  ],
  publications: [
    'publications', 'papers', 'research', 'research and publications', 'talks', 'pubblicazioni', 'publicaciones',
    'publikationen', 'veroffentlichungen',
  ],
  interests: [
    'interests', 'hobbies', 'hobbies and interests', 'interests and hobbies', 'personal interests', 'interessi',
    'hobby', 'hobby e interessi', 'interessi personali', 'tempo libero', 'intereses', 'aficiones',
    'centres d interet', 'loisirs', 'interessen', 'hobbys',
  ],
  custom: [
    'references', 'referenze', 'referencias', 'additional information', 'informazioni aggiuntive',
    'ulteriori informazioni', 'other', 'altro', 'activities', 'extracurricular activities', 'leadership',
    'leadership and activities', 'attivita', 'memberships', 'affiliations', 'associazioni', 'patente',
    'driving license',
  ],
  contact: [
    'contact', 'contacts', 'contact information', 'contact details', 'personal information', 'personal details',
    'personal data', 'contatti', 'recapiti', 'informazioni personali', 'dati personali', 'contacto',
    'datos personales', 'coordonnees', 'informations personnelles', 'kontakt', 'kontaktdaten', 'personliche daten',
    'informacion personal', 'informacion de contacto', 'information personnelle', 'etat civil', 'angaben zur person', 'personliche angaben',
  ],
}

/** Lowercase, no accents, no punctuation, single spaces: "Work Experience:" -> "work experience". */
export function normalizeHeading(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const HEADING_INDEX: ReadonlyMap<string, HeadingKind> = new Map(
  (Object.entries(HEADING_ALIASES) as [HeadingKind, readonly string[]][]).flatMap(([kind, aliases]) =>
    aliases.map((alias) => [normalizeHeading(alias), kind] as const),
  ),
)

/** Beginnings of the words that tell sections apart, the most telling first. */
const HEADING_STEMS: readonly [HeadingKind, RegExp][] = [
  ['volunteering', /^(?:volunt|volont|benevol|ehrenamt)/],
  ['languages', /^(?:languages?|lingu[ae]s?|linguistic|idiomas?|langues?|sprach)/],
  ['certifications', /^(?:certifi(?!ed)|licen[sc]|zertifi|cours|cors[io]|cursos?|weiterbildung|abilitazion)/],
  ['publications', /^(?:publication|pubblicazion|publicacion|publikation|veroffentlich|papers|talks|conferenc)/],
  ['awards', /^(?:awards?|hono[u]?rs?|premi|riconosciment|premios|logros|achievements?|accomplishments?|distinctions?|auszeichnung|scholarships?)$/],
  ['projects', /^(?:projects?|progett|proyectos?|projets?|projekte?|portfolio)/],
  ['education', /^(?:educat|academic|istruzion|formazion|formacion|estudios|studi$|studies|titol[io]|qualifications|ausbildung|bildung|studium|diplom)|(?:bildung|studium)$/],
  ['skills', /^(?:skills?|competen|conoscenz|capacita|abilita$|habilidad|conocimient|aptitud|kenntnis|fahigkeit|kompetenz|expertise|technolog|tools|strumenti|strengths)|(?:kenntnisse|fahigkeiten|kompetenzen)$/],
  ['experience', /^(?:experien|esperienz|employment|erfahrung|berufserfahrung|werdegang|career|carriera|occupation|impieghi|internships?|berufs?(?!ziel)|beruflich|trayectoria|practicas|praktik|stages$)|(?:erfahrung|praxis|tatigkeiten)$/],
  ['interests', /^(?:interests?|hobb|interess|intereses|aficiones|loisirs|passioni)/],
  ['summary', /^(?:summary|profil|about|objective|obiettiv|sommario|presentazion|resumen|zusammenfassung|introduction|overview)/],
  ['contact', /^(?:contact|contatt|recapit|kontakt|coordonnees)/],
]
/** Words that only qualify a heading: they never make a line something else. */
const HEADING_FILLERS = new Set(
  (
    'and e ed y et und or o of the in di del della dei delle de des du la le les i gli mie my key core main other altre altri altra otras autres ' +
    'personal personali personale professional professionali professionale profesional professionnel professionnelle technical tecniche tecnica ' +
    'digital digitali digitales informatiche relevant selected additional work lavorativa lavorative lavoro laboral background history ' +
    'percorso esperienze training hard soft it recent previous conosciute straniere foreign extra extracurricular general research teaching ' +
    'chiave clave cles cle industry information personali accademica accademico accademiche activities attivita memberships tools software ' +
    'top main principali principale principales principaux wichtigste'
  ).split(' '),
)

/** A heading never ends with one of these; a line that does goes on below. */
const HEADING_CONNECTORS = new Set('and e ed y et und or o of the in di del della dei delle de des du la le les i gli mie my'.split(' '))

/**
 * The section type a heading names, or null when the text is not a known
 * heading. Besides the exact names above, it accepts combinations of their
 * words: "Work Experience & Internships", "Conoscenze informatiche e altre
 * competenze".
 */
export function matchHeading(text: string): HeadingKind | null {
  const value = normalizeHeading(text)
  const exact = HEADING_INDEX.get(value)
  if (exact) return exact
  const words = value.split(' ')
  if (words.length < 2 || words.length > 7 || HEADING_CONNECTORS.has(words.at(-1)!)) return null
  const kindOf = (word: string) => HEADING_STEMS.find(([, stem]) => stem.test(word))?.[0]
  if (!words.every((word) => HEADING_FILLERS.has(word) || kindOf(word))) return null
  return guessHeading(value)
}

/** Whether the text is one of the usual section names, word for word. */
export function isUsualHeading(text: string): boolean {
  return HEADING_INDEX.has(normalizeHeading(text))
}

/** The section a line that is known to be a heading most likely names: "Things I'm good at: skills". */
export function guessHeading(text: string): HeadingKind | null {
  const words = normalizeHeading(text).split(' ')
  // The first word that says something decides: "Skills & Interests" are mostly skills.
  for (const word of words) {
    const kind = HEADING_STEMS.find(([, stem]) => stem.test(word))?.[0]
    if (kind) return kind
  }
  return null
}
