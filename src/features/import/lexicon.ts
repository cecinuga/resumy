import { normalizeHeading } from './headings'

/**
 * Words that tell a job title from a company and a degree from a school, in
 * the languages headings are recognised in. They only have to be right most
 * of the time: every entry of a section is laid out the same way, so the
 * entries vote together on which part is which (see parseEntries.ts).
 */

const words = (list: string): string => list.trim().split(/\s+/).join('|')
const pattern = (list: string): RegExp => new RegExp(`(?:^| )(?:${words(list)})(?= |$)`)

/** Endings are listed where one covers many jobs ("…ista", "…trice"), checked on words of six letters or more. */
const ROLE = pattern(`
  engineers? developers? programmer coder managers? designers? analysts? scientists? consultants? specialists? directors? interns?
  internship architects? officers? assistants? coordinators? administrators? admin technicians? founder cofounder owner heads? lead
  leader president chief ceo cto cfo coo cmo vp partner associates? advisor adviser agent representative rep supervisor superintendent
  operator worker clerk cashier secretary receptionist accountant auditor bookkeeper controller buyer planner strategist economist
  statistician researcher research fellow postdoc professor lecturer teacher tutor instructor trainer coach educator librarian
  nurse doctor physician surgeon dentist pharmacist therapist psychologist paramedic caregiver midwife veterinarian
  lawyer attorney paralegal judge notary writer editor copywriter journalist reporter translator interpreter photographer
  videographer illustrator animator artist musician actor producer chef cook baker waiter waitress bartender barista host hostess
  driver pilot mechanic electrician plumber carpenter welder builder foreman surveyor guard soldier firefighter volunteer mentor
  freelancer freelance contractor recruiter marketer salesperson seller evangelist maintainer tester devops sysadmin webmaster scrum
  master trainee apprentice student ambassador member treasurer creator superviser stylist hairdresser cleaner gardener farmer
  ingegnere sviluppatore sviluppatrice programmatore programmatrice responsabile tecnico tecnica consulente stagista tirocinante
  tirocinio impiegato impiegata addetto addetta operaio operaia commesso commessa cameriere cameriera cuoco cuoca infermiere
  infermiera medico docente insegnante maestro maestra professore professoressa ricercatore ricercatrice direttore direttrice
  assistente segretaria segretario ragioniere contabile avvocato architetto geometra magazziniere autista venditore venditrice agente
  coordinatore coordinatrice collaboratore collaboratrice educatore educatrice animatore animatrice traduttore traduttrice redattore
  redattrice grafico grafica fondatore titolare socio volontario volontaria amministratore analista progettista capo capocantiere
  operatore operatrice istruttore istruttrice apprendista praticante psicologo psicologa farmacista fisioterapista parrucchiere
  ingeniero ingeniera desarrollador desarrolladora programador gerente director directora jefe jefa consultor consultora tecnico
  becario becaria practicas profesor profesora enfermero enfermera abogado abogada camarero vendedor vendedora administrativo
  administrativa encargado encargada investigador auxiliar ayudante disenador disenadora
  ingenieur ingenieure developpeur developpeuse responsable chef chargee? charge consultante? technicien technicienne stagiaire
  directeur directrice assistante? vendeur vendeuse enseignante? professeur infirmier infirmiere comptable gestionnaire conseiller
  conseillere redacteur chercheur alternante? graphiste
  entwickler entwicklerin softwareentwickler ingenieurin leiter leiterin geschaftsfuhrer berater beraterin praktikant praktikantin
  werkstudent werkstudentin mitarbeiter mitarbeiterin techniker lehrer lehrerin krankenschwester krankenpfleger kaufmann kauffrau
  sachbearbeiter assistentin referent referentin verkaufer forscher teamleiter projektleiter
`)
const ROLE_ENDING = /(?:^| )\p{L}{3,}(?:ologist|ographer|keeper|ician|ista|trice|tore|tora|iere|euse|erin)(?= |$)/u
/** Also said of teams and departments, so weaker evidence. */
const LEVEL = pattern('senior junior sr jr principal staff mid entry level executive deputy vice assistant acting interim full stack')

const ORGANIZATION = pattern(`
  inc incorporated ltd limited llc llp plc corp corporation co company companies gmbh ag kg ohg mbh se sa sas sarl eurl bv nv ab oy as
  aps spa srl srls snc sapa scarl coop cooperativa cooperative onlus aps asd sl slu ltda pty group gruppo grupo groupe holding holdings
  labs? laboratories laboratorio laboratori studio studios agency agenzia agencia agence partners ventures solutions systems services
  servizi servicios software technologies technology tech consulting consultancy industries industrie bank banca banco banque
  insurance assicurazioni hospital ospedale clinica clinic hopital krankenhaus klinikum policlinico asl asst irccs center centre
  centro zentrum foundation fondazione fundacion fondation association associazione asociacion verein society societa sociedad societe
  ministry ministero ministerio comune municipality regione provincia council government army navy museum museo library biblioteca
  restaurant ristorante restaurante trattoria pizzeria hotel albergo bar cafe caffe shop store negozio supermarket supermercato
  farmacia pharmacy church parrocchia theater theatre teatro press publishing editrice edizioni media network networks airlines airways
  motors energy energia pharma pharmaceuticals healthcare payments analytics logistics foods farm farms factory cross croce league
  home homes institute istituto construcciones ayuntamiento consultores hermanos cabinet mairie etablissements ets boulangerie boulangeries
  stadtverwaltung stadtwerke werke verlag kanzlei ditta azienda costruzioni
`)

const DEGREE = pattern(`
  bachelors? masters? degree phd ph doctorate doctor doctoral diploma laurea magistrale triennale dottorato bsc msc ba bs ma ms mba bba
  beng meng llb llm mphil md associate minor major honours honors graduate undergraduate certificate certificazione certification
  maturita perito qualifica corso course bootcamp specializzazione specialization licenciatura grado master maestria doctorado
  bachillerato tecnico formacion licence baccalaureat bac bts dut doctorat abitur ausbildung magister staatsexamen promotion gcse gcses
  levels? ged erasmus exchange scambio
`)
const SCHOOL = pattern(`
  university college school institute academy polytechnic faculty universita politecnico istituto liceo scuola accademia ateneo itis
  itc its iti conservatorio universidad universitat instituto escuela colegio facultad politecnica universite ecole lycee institut
  hochschule fachhochschule universitat gymnasium schule tu eth epfl mit ucla nyu luiss bocconi sapienza
  coursera udemy udacity edx
`)
/** Parts of an organization rather than its name: they stay with the job title. */
const DEPARTMENT = pattern('department dept division unit team office reparto ufficio dipartimento abteilung departamento departement')

const count = (text: string, tests: readonly [RegExp, number][]): number =>
  tests.reduce((sum, [test, weight]) => sum + (test.test(text) ? weight : 0), 0)

/** Above zero for a job title, below zero for an employer, near zero when the words don't say. */
export function roleScore(text: string): number {
  const value = normalizeLegalForms(text)
  // The head of a title comes last in English ("Marketing Manager") and first elsewhere: anywhere will do.
  const role = count(value, [[ROLE, 2], [ROLE_ENDING, 1], [LEVEL, 0.75], [DEPARTMENT, 0.5]])
  const organization = count(value, [[ORGANIZATION, 2], [SCHOOL, 1.5]])
  return role - organization
}

/** Above zero for a degree or a course, below zero for a school. */
export function degreeScore(text: string): number {
  const value = normalizeLegalForms(text)
  const field = /(?:^| )(?:in|of|en|di) \p{L}/u.test(value) ? 0.25 : 0
  return count(value, [[DEGREE, 2]]) + field - count(value, [[SCHOOL, 2.5], [ORGANIZATION, 0.75]])
}

/** Abbreviations that are ordinary words when they aren't in capitals: "MIT" and the German "mit". */
const PLAIN_WORDS = /(?<![\p{L}.])(?:mit|se|as|sa|ma|ba|ms|co|ab|ag|tu|eu|me|do|bar|home|homes|lead|major|minor|media|systems?|services?|software|solutions|technology|technologies|energy|energia|servizi|servicios)(?![\p{L}.])/gu

/** "S.p.A." -> "spa", so that the punctuation doesn't hide the legal form. */
function normalizeLegalForms(text: string): string {
  const named = /\p{Lu}/u.test(text) ? text.replace(PLAIN_WORDS, ' ') : text
  return normalizeHeading(named.replace(/\b((?:\p{L}\.){2,}\p{L}?)/gu, (match) => match.replace(/\./g, '')))
}

/** Words inside an organization's name, used to keep it from being read as a place. */
export function namesOrganization(text: string): boolean {
  const value = normalizeLegalForms(text)
  return ORGANIZATION.test(value) || SCHOOL.test(value)
}
