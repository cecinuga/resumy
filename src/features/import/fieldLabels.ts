import { normalizeHeading } from './headings'

/** What a labelled value is: "Occupation or position held: Nurse" names the job title. */
export type FieldName = 'date' | 'title' | 'organization' | 'location' | 'details' | 'note'

/**
 * Labels printed next to the values, as the Europass and the older "European
 * format" CVs do, still the most common ones in Italy.
 */
const LABELS: Record<FieldName, readonly string[]> = {
  date: ['date', 'dates', 'dates from to', 'date da a', 'data', 'periodo', 'period', 'fechas', 'fecha', 'dates de a', 'datum', 'daten', 'zeitraum', 'periode', 'anni', 'years', 'durata', 'duration'],
  title: [
    'occupation or position held', 'position held', 'position', 'role', 'job title', 'lavoro o posizione ricoperti', 'posizione ricoperta',
    'posizione', 'tipo di impiego', 'mansione', 'ruolo', 'qualifica', 'qualifica conseguita', 'titolo della qualifica rilasciata', 'titolo di studio',
    'titolo conseguito', 'title of qualification awarded', 'qualification', 'degree', 'puesto', 'cargo', 'funcion', 'fonction', 'stelle', 'tatigkeit', 'profesion o cargo desempenado',
    'titulo de la cualificacion obtenida', 'fonction ou poste occupe', 'intitule du certificat ou diplome delivre', 'poste', 'beruf oder funktion', 'position held as',
  ],
  organization: [
    'name and address of employer', 'employer', 'company', 'organisation', 'organization', 'nome e indirizzo del datore di lavoro', 'datore di lavoro', 'azienda',
    'name and type of organisation providing education and training', 'name and type of organisation providing education', 'institution', 'school',
    'nome e tipo di istituto di istruzione o formazione', 'nome e tipo d istituto di istruzione o formazione', 'nome e tipo d organizzazione erogatrice dell istruzione e formazione',
    'istituto', 'nombre y direccion de la empresa', 'nombre y direccion del empleador', 'empresa', 'entreprise', 'societe', 'unternehmen', 'firma', 'societa', 'ente', 'nom et adresse de l employeur', 'employeur',
    'name und adresse des arbeitgebers', 'arbeitgeber',
  ],
  location: ['city', 'location', 'place', 'luogo', 'citta', 'sede', 'ciudad', 'lugar', 'ville', 'lieu', 'ort', 'stadt', 'country', 'paese', 'pais', 'pays', 'land'],
  details: [
    'main activities and responsibilities', 'principali mansioni e responsabilita', 'principali attivita e responsabilita', 'responsabilita', 'mansioni', 'responsibilities',
    'principal subjects occupational skills covered', 'principal subjects occupational skills covered', 'principali materie abilita professionali oggetto dello studio',
    'principali tematiche competenze professionali acquisite', 'funciones y responsabilidades principales', 'principales funciones y responsabilidades',
    'activites et responsabilites principales', 'principales activites et responsabilites',
  ],
  note: [
    'type of business or sector', 'tipo di azienda o settore', 'tipo di attivita o settore', 'settore', 'livello nella classificazione nazionale',
    'level in national classification', 'livello nella classificazione nazionale se pertinente', 'level in national or international classification',
    'tipo de empresa o sector', 'type ou secteur d activite', 'grade', 'final grade', 'voto', 'voto finale', 'votazione', 'thesis', 'tesi', 'website', 'sito web', 'sito internet',
    'field of study', 'field s of study', 'campo di studio', 'level in eqf', 'livello eqf',
  ],
}

const INDEX: ReadonlyMap<string, FieldName> = new Map(
  (Object.entries(LABELS) as [FieldName, readonly string[]][]).flatMap(([field, labels]) => labels.map((label) => [label, field] as const)),
)

/** The official labels come in many wordings, by country and year, but they all start alike. */
const BEGINNINGS: readonly [FieldName, RegExp][] = [
  ['organization', /^(?:nome e indirizzo|name and address|nombre y direccion|nom et adresse|name und adresse|nome e tipo|name and type|nombre y tipo|nom et type|name und art) (?:d|of|de|del|du|des|der)\b.{3,}/],
  ['title', /^(?:titolo della qualifica|title of (?:the )?qualification|titulo de la cualificacion|intitule du (?:certificat|diplome)|bezeichnung der (?:erworbenen )?qualifikation|(?:occupation|profesion|fonction|lavoro|beruf) (?:or|o|ou|oder) \p{L}+)/u],
  ['details', /^(?:main|principal[ei]?s?|wichtigste|hauptsachliche|funciones y) (?:activit|mansioni|attivita|funciones|tatigkeiten|responsab|activites|actividades)/],
  ['note', /^(?:type of business|tipo di (?:azienda|attivita)|tipo de (?:empresa|actividad)|type ou secteur|tatigkeitsbereich|niveau|nivel|level|livello)\b/],
]

/** The field a label names, or null when the text is not a known label. */
export function matchFieldLabel(text: string): FieldName | null {
  const label = normalizeHeading(text)
  const known = INDEX.get(label)
  if (known) return known
  return label.split(' ').length <= 12 ? (BEGINNINGS.find(([, beginning]) => beginning.test(label))?.[0] ?? null) : null
}
