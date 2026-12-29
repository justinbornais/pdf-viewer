import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getErrorMessage } from './errors';

/**
 * Download the PDF document with delayed object URL cleanup so browsers
 * have time to initiate the download stream.
 */
export async function downloadPdf(
  pdfDocument: PDFDocumentProxy,
  filename: string = 'document.pdf'
): Promise<void> {
  try {
    const data = await pdfDocument.getData();
    const blob = new Blob([data as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();

    // Delay revocation so browsers do not cancel the download before reading the blob
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  } catch (error: unknown) {
    throw new Error(`Failed to download PDF: ${getErrorMessage(error)}`);
  }
}

/**
 * Derive a safe PDF filename from a URL string.
 */
export function getFilenameFromUrl(url: string): string {
  try {
    const parsed = new URL(url, window.location.href);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last) {
      const decoded = decodeURIComponent(last);
      return decoded.toLowerCase().endsWith('.pdf') ? decoded : `${decoded}.pdf`;
    }
  } catch {
    // Ignore malformed URLs and fall back to default
  }
  return 'document.pdf';
}
