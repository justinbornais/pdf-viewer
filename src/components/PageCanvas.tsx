import { useEffect, useRef } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { getErrorName } from '../utils/errors';

interface PageCanvasProps {
  pdfDocument: PDFDocumentProxy;
  pageNumber: number;
  zoomLevel: number;
  width: number;
  height: number;
}

export function PageCanvas({ pdfDocument, pageNumber, zoomLevel, width, height }: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    const canvas = canvasRef.current;

    const renderPage = async () => {
      if (!canvas) return;

      try {
        const page = await pdfDocument.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale: zoomLevel });
        const context = canvas.getContext('2d');
        if (!context || cancelled) return;

        canvas.height = viewport.height;
        canvas.width = viewport.width;

        renderTask = page.render({
          canvas,
          canvasContext: context,
          viewport,
        });

        await renderTask.promise;
      } catch (error: unknown) {
        if (cancelled || getErrorName(error) === 'RenderingCancelledException') {
          return;
        }
        console.error(`Error rendering page ${pageNumber}:`, error);
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
        renderTask = null;
      }
    };
  }, [pdfDocument, pageNumber, zoomLevel]);

  return (
    <canvas
      ref={canvasRef}
      className="shadow-lg mx-auto"
      style={{ maxWidth: `${width}px`, maxHeight: `${height}px` }}
      role="img"
      aria-label={`PDF page ${pageNumber}`}
    />
  );
}
