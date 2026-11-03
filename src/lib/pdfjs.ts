import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// This module is imported lazily, so pdf.js only loads once a PDF is read or shown.
GlobalWorkerOptions.workerSrc = workerUrl

export { getDocument, OPS }
