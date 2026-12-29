import { useEffect, useRef } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { getErrorName } from '../utils/errors';

const MAX_DPR = 2;
const MAX_CANVAS_PIXELS = 16_000_000;

interface PageCanvasProps {
  pdfDocument: PDFDocumentProxy;
  pageNumber: number;
  zoomLevel: number;
  displayScale?: number;
  width: number;
  height: number;
  onPageDimensions?: (pageNumber: number, width: number, height: number) => void;
}

export function PageCanvas({
  pdfDocument,
  pageNumber,
  zoomLevel,
  displayScale = 1,
  width,
  height,
  onPageDimensions,
}: PageCanvasProps) {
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

        const baseViewport = page.getViewport({ scale: 1 });
        onPageDimensions?.(pageNumber, baseViewport.width, baseViewport.height);

        const viewport = page.getViewport({ scale: zoomLevel });
        const context = canvas.getContext('2d');
        if (!context || cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        const pixelArea = Math.max(1, viewport.width * viewport.height);
        const maxScaleForBudget = Math.sqrt(MAX_CANVAS_PIXELS / pixelArea);
        const outputScale = Math.max(0.5, Math.min(dpr, maxScaleForBudget));

        const displayWidth = Math.max(1, Math.floor(viewport.width));
        const displayHeight = Math.max(1, Math.floor(viewport.height));

        canvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
        canvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
        canvas.style.width = `${displayWidth}px`;
        canvas.style.height = `${displayHeight}px`;

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

        renderTask = page.render({
          canvas,
          canvasContext: context,
          viewport,
          transform,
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
  }, [pdfDocument, pageNumber, zoomLevel, onPageDimensions]);

  // Explicitly release GPU/CPU bitmap backing memory when unmounted
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="shadow-lg block bg-white"
      style={{
        width: width > 0 ? `${Math.floor(width)}px` : undefined,
        height: height > 0 ? `${Math.floor(height)}px` : undefined,
        transform: Math.abs(displayScale - 1) > 0.001 ? `scale(${displayScale})` : undefined,
        transformOrigin: 'top left',
      }}
      role="img"
      aria-label={`PDF page ${pageNumber}`}
    />
  );
}
