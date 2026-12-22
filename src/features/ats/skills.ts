/**
 * Skills job ads ask for, in many trades, with the other names they go by.
 * One per line: the usual name first, then its other names in English,
 * Italian, Spanish, French and German. A leading "=" marks a name that is
 * also an everyday word ("Go", "Excel"): see hasTerm in terms.ts.
 *
 * Skills missing from this list are still picked up from an ad when they
 * look like names or acronyms (see jobAd.ts).
 */
const SKILLS = `
JavaScript|JS|ECMAScript|ES6
TypeScript
Python
Java
C#|C sharp
C++|cpp
=C
=Go|Golang
=Rust
=R|RStudio
=Swift|SwiftUI
Kotlin
PHP
Ruby
Ruby on Rails|Rails
Scala
Perl
MATLAB
=Julia
Dart
Objective-C
Bash|Shell scripting|Shell script
PowerShell
SQL
PL/SQL
T-SQL
VBA|Visual Basic
HTML|HTML5
CSS|CSS3
Sass|SCSS
Tailwind CSS|Tailwind
React|React.js|ReactJS
React Native
Next.js|NextJS
Vue.js|=Vue|VueJS
Angular|AngularJS
Svelte
Redux
jQuery
Node.js|NodeJS|Node
=Express|Express.js|ExpressJS
NestJS|Nest.js
Django
Flask
FastAPI
=Spring|Spring Boot|SpringBoot
Hibernate
.NET|dotnet|.NET Core|ASP.NET
Laravel
Symfony
Flutter
Android
iOS
WebAssembly|WASM
GraphQL
REST API|API REST|=REST|RESTful|RESTful API
gRPC
Microservices|microservizi|microservicios|Microservice architecture
Event-driven architecture
Distributed systems|sistemi distribuiti|sistemas distribuidos
System design
Object-oriented programming|OOP
Design patterns
Data structures
Algorithms|algoritmi
PostgreSQL|Postgres
MySQL
SQL Server|MSSQL
Oracle Database|Oracle DB
MongoDB
Redis
Elasticsearch|OpenSearch
Cassandra
DynamoDB
SQLite
NoSQL
Snowflake
BigQuery
Redshift
Databricks
dbt
Apache Spark|PySpark|=Spark
Hadoop
Apache Kafka|Kafka
RabbitMQ
Apache Airflow|Airflow
ETL|ELT
Data warehouse|data warehousing|DWH
Data modeling|data modelling|modellazione dati
Data engineering
Data pipelines
Data analysis|data analytics|analisi dei dati|analisi dati|análisis de datos|analyse de données|Datenanalyse
Data visualization|data visualisation|visualizzazione dati
Data science
Data governance
Data entry|inserimento dati
Business intelligence
Power BI|PowerBI
Tableau
Looker|Looker Studio|Google Data Studio
Qlik|QlikView|Qlik Sense
Statistics|statistical analysis|statistica|estadística|statistiques|Statistik
A/B testing|split testing
SPSS
=SAS
=Stata
pandas
NumPy
scikit-learn|sklearn
TensorFlow
PyTorch
Keras
Machine learning|=ML
Deep learning
Natural language processing|NLP
Computer vision
Large language models|LLM|LLMs
Generative AI|GenAI
MLOps
Prompt engineering
AWS|Amazon Web Services
Microsoft Azure|Azure
Google Cloud|GCP|Google Cloud Platform
Docker
Kubernetes|K8s
Helm
Terraform
Ansible
Jenkins
GitHub Actions
GitLab CI|GitLab CI/CD
CI/CD|continuous integration|continuous delivery|continuous deployment
DevOps
Site reliability engineering|SRE
Git
GitHub
GitLab
Bitbucket
Linux
Unix
Windows Server
Active Directory
VMware
Virtualization
Serverless
Prometheus
Grafana
Datadog
Splunk
Observability
Computer networks|network administration|reti informatiche
TCP/IP
Cisco|CCNA
Firewall
VPN
Cybersecurity|cyber security|information security|sicurezza informatica|ciberseguridad|cybersécurité|IT-Sicherheit
Penetration testing|pentesting
SIEM
ISO 27001|ISO/IEC 27001
OAuth
Technical support|help desk|helpdesk|assistenza tecnica|soporte técnico|support technique
Software testing|QA testing|quality assurance testing
Unit testing|unit tests|test unitari
Test automation|automated testing
Test-driven development|TDD
Selenium
Cypress
Playwright
Jest
JUnit
Postman
Webpack
Vite
Embedded systems|sistemi embedded|embedded software
Firmware
IoT|Internet of Things
PLC|PLC programming|programmazione PLC
SCADA
Robotics|robotica|robótica|robotique|Robotik
Blockchain
=Unity
Unreal Engine
Agile|Agile methodologies|metodologie agili|metodologías ágiles|méthodes agiles
Scrum
Kanban
Jira
Confluence
Asana
Trello
=Notion
Monday.com
MS Project|Microsoft Project
Project management|gestione progetti|gestione di progetti|project manager|gestión de proyectos|gestion de projet|Projektmanagement
Program management|programme management
Product management|product manager
Product roadmap|roadmapping
Product strategy
Portfolio management
Stakeholder management|gestione degli stakeholder
Change management|gestione del cambiamento|gestión del cambio
Risk management|gestione del rischio|gestión de riesgos|gestion des risques|Risikomanagement
Resource planning
Budget management|budgeting|gestione del budget|gestione budget|presupuestos|gestion budgétaire|Budgetierung
Process improvement|miglioramento dei processi|mejora de procesos|Prozessoptimierung
Business analysis|business analyst|analisi di business
Requirements gathering|requirements analysis|raccolta requisiti|analisi dei requisiti
Business development|sviluppo commerciale|desarrollo de negocio|développement commercial
Strategic planning|pianificazione strategica|planificación estratégica
Vendor management|gestione fornitori|gestión de proveedores
Contract negotiation|negoziazione contratti
Negotiation|negoziazione|negociación|négociation
PMP
PRINCE2
ITIL
Six Sigma|Lean Six Sigma
Lean manufacturing|lean production
Kaizen
Leadership
Team management|people management|gestione del team|gestione di team|gestión de equipos|management d'équipe|Teamleitung|Mitarbeiterführung
Mentoring|coaching
Communication skills|communication|capacità comunicative|doti comunicative|comunicazione|habilidades de comunicación|Kommunikationsfähigkeit
Problem solving|problem-solving|risoluzione dei problemi|resolución de problemas|résolution de problèmes
Teamwork|team work|lavoro di squadra|lavoro in team|trabajo en equipo|travail d'équipe|Teamfähigkeit
Time management|gestione del tempo|gestión del tiempo|gestion du temps|Zeitmanagement
Public speaking
Presentation skills
Technical writing|documentazione tecnica
UX design|user experience|user experience design
UI design|user interface design
UX research|user research
Interaction design
Product design
Wireframing|wireframes
Prototyping|prototipazione
Usability testing
Design systems
Accessibility|WCAG|accessibilità|accesibilidad|accessibilité|Barrierefreiheit
Responsive design
Graphic design|progettazione grafica|diseño gráfico|graphisme|Grafikdesign
Figma
=Sketch
Adobe XD
Adobe Creative Suite|Adobe Creative Cloud|Creative Cloud|Creative Suite
Photoshop
Illustrator
InDesign
After Effects
Premiere Pro|Adobe Premiere
Final Cut Pro
Canva
Blender
3D modeling|3D modelling|modellazione 3D|modelado 3D
Video editing|montaggio video|edición de vídeo|montage vidéo|Videobearbeitung
Photography|fotografia|fotografía|photographie|Fotografie
AutoCAD
SolidWorks
CATIA
Revit
BIM
SketchUp
CAD
ArcGIS
QGIS
GIS
Digital marketing|marketing digitale|marketing digital|Online-Marketing
Content marketing
Content creation|creazione di contenuti|creación de contenido
Copywriting
SEO|search engine optimization|search engine optimisation
=SEM|search engine marketing
PPC|pay-per-click
Google Ads|AdWords|Google AdWords
Meta Ads|Facebook Ads
Google Analytics|GA4
Google Tag Manager|GTM
Email marketing
Marketing automation
Social media management|social media marketing|gestione dei social media|social media
Brand management
Market research|ricerche di mercato|analisi di mercato|investigación de mercado|étude de marché|Marktforschung
Lead generation
Public relations|pubbliche relazioni|relaciones públicas|relations publiques|Öffentlichkeitsarbeit
Event planning|event management|organizzazione eventi|organización de eventos
CRM|customer relationship management
Salesforce
HubSpot
Zendesk
Mailchimp
WordPress
Shopify
Magento
WooCommerce
Webflow
CMS|content management system
E-commerce|ecommerce|commercio elettronico|comercio electrónico
Sales|vendite|ventas|ventes|Vertrieb
B2B
B2C
Account management|gestione clienti|key account management
Cold calling|telemarketing
Inside sales
Customer service|assistenza clienti|servizio clienti|customer care|atención al cliente|service client|Kundenservice|Kundenbetreuung
Customer success
Customer support|supporto clienti
Upselling|cross-selling
Point of sale|POS|registratore di cassa
Cash handling|gestione cassa
Merchandising|visual merchandising
Accounting|contabilità|contabilidad|comptabilité|Buchhaltung
Bookkeeping
Accounts payable|contabilità fornitori
Accounts receivable|contabilità clienti
Financial analysis|analisi finanziaria|análisis financiero|analyse financière|Finanzanalyse
Financial modeling|financial modelling
Financial reporting|rendicontazione finanziaria
Forecasting
Auditing|audit|revisione contabile|auditoría
Internal controls
Tax|tax preparation|fiscalità|fiscalidad|fiscalité|Steuerrecht
Payroll|buste paga|elaborazione paghe|nóminas|Lohnabrechnung
IFRS
GAAP|US GAAP
Management accounting|controlling|controllo di gestione
Treasury
Invoicing|fatturazione|facturación|facturation|Rechnungsstellung
QuickBooks
Xero
SAP
SAP S/4HANA|S/4HANA
Oracle ERP|Oracle Financials
NetSuite
ERP
Microsoft Dynamics|Dynamics 365
Microsoft Excel|=Excel
Pivot tables|tabelle pivot|tablas dinámicas
Microsoft Office|MS Office|Office 365|Microsoft 365|pacchetto Office|paquete Office
Microsoft Word|MS Word
PowerPoint
=Outlook|Microsoft Outlook
SharePoint
Google Workspace|G Suite
Google Sheets
=Slack
Recruiting|recruitment|talent acquisition|selezione del personale|selección de personal|recrutement|Personalbeschaffung
Onboarding
Employee relations
Performance management
Human resources|=HR|risorse umane|recursos humanos|ressources humaines|Personalwesen
HRIS
=Workday
Staff training|employee training|training delivery|formazione del personale
Labor law|labour law|diritto del lavoro|derecho laboral|droit du travail|Arbeitsrecht
Compliance|regulatory compliance
GDPR|RGPD|DSGVO
HIPAA
Contract management|gestione contratti
Contract law|diritto contrattuale
Corporate law|diritto societario
Legal research|ricerca giuridica
Litigation|contenzioso
Intellectual property|proprietà intellettuale
Due diligence
AML|anti-money laundering|antiriciclaggio
KYC
Supply chain|supply chain management|catena di fornitura|cadena de suministro|chaîne d'approvisionnement|Lieferkette
Logistics|logistica|logística|logistique|Logistik
Procurement|purchasing|approvvigionamento|acquisti|compras|achats|Einkauf
Inventory management|gestione magazzino|gestione del magazzino|gestión de inventario|gestion des stocks|Lagerverwaltung
Warehouse|warehouse management|magazzino|almacén|entrepôt|Lagerarbeit
Forklift|forklift operation|muletto|carrello elevatore|carretilla elevadora|chariot élévateur|Gabelstapler
Quality control|controllo qualità|control de calidad|contrôle qualité|Qualitätskontrolle
Quality assurance|QA|assicurazione qualità
ISO 9001
Health and safety|occupational safety|sicurezza sul lavoro|seguridad laboral|Arbeitssicherheit
OSHA
HACCP
GMP|good manufacturing practice
Production planning|pianificazione della produzione
Preventive maintenance|manutenzione preventiva
Mechanical design|progettazione meccanica
Electrical engineering|ingegneria elettrica
Mechanical engineering|ingegneria meccanica
Civil engineering|ingegneria civile
Welding|saldatura|soldadura|soudage|Schweißen
CNC|CNC machining
Troubleshooting|risoluzione guasti
Patient care|assistenza al paziente|atención al paciente|soins aux patients|Patientenversorgung
Electronic health records|EHR|EMR|electronic medical records|cartella clinica elettronica
Phlebotomy
CPR|BLS|basic life support|BLSD
First aid|primo soccorso|primeros auxilios|premiers secours|Erste Hilfe
Triage
Medication administration|somministrazione farmaci
Clinical research|ricerca clinica
Clinical trials|studi clinici
Nursing|infermieristica|enfermería|soins infirmiers|Krankenpflege
Medical terminology
Good clinical practice
Laboratory techniques|tecniche di laboratorio
PCR
HPLC
Curriculum development|curriculum design
Lesson planning|programmazione didattica
Classroom management|gestione della classe
Teaching|insegnamento|enseñanza|enseignement
Special education|sostegno didattico
Translation|traduzione|traducción|traduction|Übersetzung
Proofreading|correzione di bozze
Scientific research|ricerca scientifica|investigación científica
Scheduling|calendar management|gestione agenda
Office administration|administrative support|segreteria|supporto amministrativo
Management reporting|reportistica|report writing|informes de gestión
Fundraising|raccolta fondi
Grant writing
Food safety|sicurezza alimentare|seguridad alimentaria
Food preparation|preparazione dei cibi
Menu planning
Hospitality|ospitalità|hostelería|hôtellerie
Reservations|gestione prenotazioni
Driving license|driver's license|driving licence|patente B|patente di guida|permis B|permiso de conducir|Führerschein
Commercial driving license|CDL|patente C
`

/** General abilities nearly every ad names. Recruiters rarely search for them, so they weigh less. */
const GENERAL_ABILITIES = new Set([
  'Leadership',
  'Mentoring',
  'Communication skills',
  'Problem solving',
  'Teamwork',
  'Time management',
  'Public speaking',
  'Presentation skills',
  'Negotiation',
])

export interface Skill {
  /** The usual name, as shown to the person. */
  label: string
  /** Every name to look for, the usual one included. */
  names: readonly string[]
  general: boolean
}

export const SKILL_LIST: readonly Skill[] = SKILLS.trim()
  .split('\n')
  .map((line) => {
    const names = line.split('|')
    const label = names[0]!.replace(/^=/, '')
    return { label, names, general: GENERAL_ABILITIES.has(label) }
  })
