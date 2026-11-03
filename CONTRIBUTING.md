# Contributing to Resumy

Thanks for helping. Bug reports and ideas are welcome as [issues](https://github.com/cecinuga/resumy/issues). This page covers running the app locally, deploying it and how the code is organized.

## Getting started

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

The first `dev`, `build` or `test` also prepares the TeX engine that makes the PDFs (see [The TeX engine](#the-tex-engine)): it downloads a 435 MB release once, keeps it in `node_modules/.cache/texlive/`, and writes the 14 MB that Resumy uses to `vendor/texlive/`.

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the Vite dev server |
| `npm run build` | Type-checks and builds to `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm test` | Runs the unit and integration tests (Vitest) |
| `npm run lint` | Lints with oxlint |
| `npm run deploy` | Builds and deploys to Firebase Hosting |
| `npm run texlive` | Prepares `vendor/texlive/` (the other scripts run it first) |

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
│   ├── latex/      The resume as a LaTeX document, and XeLaTeX in a Web Worker
│   ├── export/     Download: the PDF, with the resume stored inside, and the checks before it
│   └── resume/     The resume model, templates, state with undo history, storage
├── lib/            Small utilities (analytics, contrast, storage…)
└── styles/         Design tokens and global styles
```

- **One model, two renderers.** Templates are plain data (`features/resume/design/templates.ts`). The editable sheet (HTML) and the PDF read the same resolved sizes, colors and font metrics, so the sheet matches the download.
- **Every PDF is made with LaTeX.** `features/latex/resumeToLatex.ts` writes the resume as a LaTeX document in memory; XeLaTeX compiles it into the PDF inside a Web Worker (`features/latex/engine/`), with the same font files the sheet uses. Everything the person types is escaped (`escape.ts`), so it can't run TeX commands. The PDF stores the resume itself, so uploading it again restores it exactly; uploading any other PDF reads its layout into the model. The Preview tab shows that PDF, drawn by pdf.js.
- **State** lives in a reducer with an undo history. New ids are created outside the reducer, which keeps it pure. Drag and drop previews moves locally and commits a single action on drop.
- **Heavy code loads on demand:** pdf.js loads when you upload or preview, the editor when you open it, and the TeX engine in the background once the editor is open.
- **Installable and offline.** `public/manifest.json` makes Resumy installable; its icons are drawn from `public/favicon.svg`. [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) generates the service worker at build time (see `vite.config.ts`). It precaches the whole app, pdf.js and the Latin font files included. The TeX engine is too large for the install: the LaTeX worker keeps its files in the browser's cache storage the first time it downloads them, so downloads work offline from then on. A new version waits until the person chooses to reload (`src/app/serviceWorker.ts`). The service worker only exists in production builds: try it with `npm run build && npm run preview`.
- **Round-trip tests** compile resumes in every template to PDF with the real TeX engine (in Node), then parse them back. This checks both the exported text and the importer.

## The TeX engine

The engine is [busytex](https://github.com/busytex/busytex), TeX Live 2026 compiled to WebAssembly, as released by [wasmtex](https://github.com/bofeizhu/wasmtex). `scripts/texlive.mjs` downloads the pinned release, checks every file against its SHA-256 hash, and writes `vendor/texlive/` (not committed):

- `busytex.wasm` and `busytex.js`, the engine and its loader (as an ES module);
- `xelatex.fmt`, LaTeX preloaded;
- `texlive.data`, the only TeX Live files the documents read, listed in `scripts/texlive-files.txt`.

When the documents change in a way that may read other TeX Live files (a new LaTeX package, say), list them again: write sample documents, trace them, and rebuild.

```bash
TEXLIVE_TRACE_DIR=/tmp/resumy-trace npx vitest run src/features/latex/traceDocuments.test.ts
node scripts/texlive.mjs --trace /tmp/resumy-trace
npm run texlive
```

The licenses of the engine and of these files are in `public/licenses/tex.txt`.

## Design

The visual design system ("Herbarium": calm, organic, like a botanist's notebook) lives in `src/styles/tokens.css`, the only place where interface colors are defined. Components use plain CSS Modules, Nunito Sans and lucide icons. `src/styles/tokens.test.ts` checks that every text and background pair in use meets WCAG AA, in both themes. Resume accent colors live in `features/resume/design/palette.ts` and are tested against white paper, because they are embedded in the PDF.

## Screenshots

The images in `.github/screenshots/` show a fictional resume. Retake them whenever the interface changes noticeably, so the README stays truthful. The install dialog shows smaller copies of them from `public/screenshots/`, so update those too.
