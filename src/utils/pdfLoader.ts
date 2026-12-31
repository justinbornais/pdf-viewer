import { pdfjsLib } from '../config/pdfjs';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { getErrorMessage, getErrorName } from './errors';

function getPdfJsResourceOptions() {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return {
    wasmUrl: `${normalizedBase}pdfjs/wasm/`,
    cMapUrl: `${normalizedBase}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${normalizedBase}pdfjs/standard_fonts/`,
    iccUrl: `${normalizedBase}pdfjs/iccs/`,
  };
}

function attachAbortSignal(
  loadingTask: PDFDocumentLoadingTask,
  signal?: AbortSignal
): () => void {
  if (!signal) {
    return () => {};
  }

  const onAbort = () => {
    void loadingTask.destroy();
  };

  if (signal.aborted) {
    onAbort();
    return () => {};
  }

  signal.addEventListener('abort', onAbort, { once: true });
  return () => {
    signal.removeEventListener('abort', onAbort);
  };
}

/**
 * Load a PDF from a URL, optionally cancellable via an AbortSignal.
 */
export async function loadPdfFromUrl(
  url: string,
  signal?: AbortSignal
): Promise<PDFDocumentProxy> {
  const loadingTask = pdfjsLib.getDocument({
    ...getPdfJsResourceOptions(),
    url,
    withCredentials: false,
  });
  const detach = attachAbortSignal(loadingTask, signal);

  try {
    return await loadingTask.promise;
  } catch (error: unknown) {
    if (signal?.aborted) {
      throw new DOMException('PDF loading aborted', 'AbortError');
    }
    const name = getErrorName(error);
    const message = getErrorMessage(error);
    if (name === 'MissingPDFException' || message.includes('CORS')) {
      throw new Error(
        'Unable to load PDF due to CORS restrictions. Please download the PDF and upload it manually.'
      );
    }
    throw new Error(`Failed to load PDF: ${message}`);
  } finally {
    detach();
  }
}

/**
 * Load a PDF from a File object using file.arrayBuffer(), optionally cancellable.
 */
export async function loadPdfFromFile(
  file: File,
  signal?: AbortSignal
): Promise<PDFDocumentProxy> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Invalid file type. Please select a PDF file.');
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch {
    throw new Error('Failed to read file');
  }

  if (signal?.aborted) {
    throw new DOMException('PDF loading aborted', 'AbortError');
  }

  const loadingTask = pdfjsLib.getDocument({
    ...getPdfJsResourceOptions(),
    data: new Uint8Array(arrayBuffer),
  });
  const detach = attachAbortSignal(loadingTask, signal);

  try {
    return await loadingTask.promise;
  } catch (error: unknown) {
    if (signal?.aborted) {
      throw new DOMException('PDF loading aborted', 'AbortError');
    }
    throw new Error(`Failed to load PDF: ${getErrorMessage(error)}`);
  } finally {
    detach();
  }
}
