import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

// Use the legacy PDF.js build + bundled local worker so browsers without
// ES2025 APIs (such as Uint8Array.prototype.toHex) load PDFs reliably.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { TextLayer } from 'pdfjs-dist/legacy/build/pdf.mjs';
export { pdfjsLib };
