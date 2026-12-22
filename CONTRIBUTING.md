# Contributing to Resumy

Thanks for helping. Bug reports and ideas are welcome as [issues](https://github.com/cecinuga/resumy/issues). This page covers running the app locally, deploying it and how the code is organized.

## Getting started

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the Vite dev server |
| `npm run build` | Type-checks and builds to `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm test` | Runs the unit and integration tests (Vitest) |
| `npm run lint` | Lints with oxlint |
| `npm run deploy` | Builds and deploys to Firebase Hosting |

## Analytics and deployment

The app is hosted on Firebase Hosting (project `resumy-4464b`, see `.firebaserc`). `firebase.json` sets up the single-page-app rewrite, long-lived caching for hashed assets and security headers, including a Content-Security-Policy that only allows the app itself plus Firebase Analytics.

Anonymous usage counts (page views, new resumes, uploads and downloads) go to Firebase Analytics; resume content is never sent. Advertising features are off, and visitors who send Global Privacy Control or Do Not Track are not tracked. To enable it, copy `.env.example` to `.env.local` and fill in the web app config from the Firebase console (*Project settings → Your apps*). Analytics stays off while the API key, app ID or measurement ID are missing.

```bash
npm install -g firebase-tools
firebase login
npm run deploy
```

## How it works

```
src/
├── app/            App shell, minimal History API router, theme, service worker, install
├── components/     Reusable UI: Button, Dialog, Drawer, Menu, Toast…
├── features/
│   ├── home/       Start page: upload or start from scratch
│   ├── editor/     Editor page, side panels and the editable sheet (drag and drop)
│   ├── import/     PDF validation, text extraction (pdf.js) and resume parsing
│   ├── export/     PDF rendering with react-pdf
│   ├── ats/        ATS score: readability checks, job ad reading and matching, PDF scan
│   └── resume/     The resume model, templates, state with undo history, storage
├── lib/            Small utilities (analytics, contrast, storage…)
└── styles/         Design tokens and global styles
```

- **One model, two renderers.** Templates are plain data (`features/resume/design/templates.ts`). The editable sheet and the PDF read the same resolved sizes and colors, so the preview matches the download.
- **The PDF is written for hiring software (ATS) first.** An ATS starts from the text it can extract from the file, so three things must hold:
  - *One column.* Nothing sits at the right margin: extractors such as Poppler and pdfminer take a right-hand block for a second column and read the dates apart from their job.
  - *Every glyph knows its character.* Call `loadPdfFonts` before rendering a `ResumeDocument`; its comment explains what breaks otherwise.
  - *Plain characters.* `printableResume` replaces the no-break hyphens, zero-width spaces and ligatures that come with pasted text.
- **State** lives in a reducer with an undo history. New ids are created outside the reducer, which keeps it pure. Drag and drop previews moves locally and commits a single action on drop.
- **Heavy code loads on demand:** pdf.js loads when you upload, react-pdf when you download, and the editor when you open it.
- **Installable and offline.** `public/manifest.json` makes Resumy installable; its icons are drawn from `public/favicon.svg`. [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) generates the service worker at build time (see `vite.config.ts`). It precaches the whole app, pdf.js, react-pdf and the Latin font files included, so uploads and downloads work offline. A new version waits until the person chooses to reload (`src/app/serviceWorker.ts`). The service worker only exists in production builds: try it with `npm run build && npm run preview`.
- **Importing** goes from geometry to meaning, all in the browser. `pdfExtract.ts` reads the text with its fonts, links and positions; `layout.ts` finds the columns and puts the lines in reading order; `flow.ts` tells wrapped lines from new ones; `headings.ts` splits the page into sections; `parseHeader.ts` and `parseEntries.ts` fill in the fields. Entries of a section are read together, so the clear ones decide how the unclear ones are read.
- **Imports from other tools** are tested on real PDF files, made with LaTeX, LibreOffice and a browser, in `src/test/resumes`. When a layout is read wrongly, add a PDF with made-up details there and what it says to `people.json`. Never add a real person's resume.
- **Round-trip tests** render resumes in every template to PDF, then parse them back. This checks both the exported text and the importer.

## The ATS score

There is no standard ATS score. Applicant tracking systems share two steps, and `src/features/ats/` has one score for each. Both are plain rules that run in the browser, so every point can be explained to the person.

**Readability (`readiness.ts`)**: can software turn the resume into fields? The checks follow what the makers of that software publish: the [Resume Quality codes of Textkernel's parser](https://developer.textkernel.com/tx-platform/v10/resume-parser/overview/parser-output) (quoted in the code as TK-nnn) and [Greenhouse's reasons a resume doesn't parse](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse). All checks add up to 100 points.

**Job match (`jobAd.ts`, `jobMatch.ts`)**: how much of what a job asks for is in the resume? It compares what ranking systems compare ([Greenhouse](https://support.greenhouse.io/hc/en-us/articles/41396009937307-Talent-Matching), [Taleo](https://docs.oracle.com/en/cloud/saas/taleo-enterprise/21b/otfru/prescreening-candidates.html), [Textkernel](https://developer.textkernel.com/tx-platform/v9/search-match/overview/querying/)):

| Criterion | Weight | Full marks when |
| --- | --- | --- |
| Skills | 50 | every skill of the ad is in the resume; nice-to-haves, general abilities and names not in `skills.ts` count half |
| Job title | 20 | a title in the resume has all the words of the job's title, level aside |
| Years of experience | 15 | the jobs cover the years asked, overlaps counted once |
| Education | 10 | the degree is the one asked or higher; half for one level below |
| Languages | 5 | every language asked is mentioned |

The weights of criteria the ad doesn't mention are shared among the others. Points and weights are Resumy's own choice: the pages above don't give theirs, and companies can set them for each job. The interface says so; never present a score as the one recruiters see.

**PDF scan (`scanPdf.ts`, `readBack.ts`)**: renders the real PDF, reads it back with the importer (without the copy of the resume stored inside) and compares field by field. It is a check, not part of the score. Other parsers may read the same file differently.

To teach the matcher a skill, add a line to `skills.ts` with its other names.

## Design

The visual design system ("Herbarium": calm, organic, like a botanist's notebook) lives in `src/styles/tokens.css`, the only place where interface colors are defined. Components use plain CSS Modules, Nunito Sans and lucide icons. `src/styles/tokens.test.ts` checks that every text and background pair in use meets WCAG AA, in both themes. Resume accent colors live in `features/resume/design/palette.ts` and are tested against white paper, because they are embedded in the PDF.

## Screenshots

The images in `.github/screenshots/` show a fictional resume. Retake them whenever the interface changes noticeably, so the README stays truthful. The install dialog shows smaller copies of them from `public/screenshots/`, so update those too.
