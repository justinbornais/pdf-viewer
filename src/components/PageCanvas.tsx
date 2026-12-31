import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { TextLayer } from '../config/pdfjs';
import { getErrorName } from '../utils/errors';
import { computeContentFitTransform, detectPageCropBox, type CropBox } from '../utils/smartCrop';
import type { LightingMode } from '../types';

const LIGHTING_FILTERS: Record<LightingMode, string | undefined> = {
  paper: undefined,
  'off-white': 'brightness(0.96) sepia(0.06)',
  warm: 'sepia(0.36) saturate(1.12) brightness(0.92) contrast(0.97)',
  dark: 'invert(0.9) hue-rotate(180deg)',
};

const MAX_DPR = 2;
const MAX_CANVAS_PIXELS = 16_000_000;
const MAX_CANVAS_DIMENSION = 4096;
const MAX_RENDER_RETRIES = 3;

interface LinkAnnotationRect {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  href?: string;
  destPage?: number;
  title?: string;
}

interface PageCanvasProps {
  pdfDocument: PDFDocumentProxy;
  pageNumber: number;
  zoomLevel: number;
  displayScale?: number;
  rotation?: number;
  lightingMode?: LightingMode;
  smartCrop?: boolean;
  cropBox?: CropBox;
  width: number;
  height: number;
  searchQuery?: string;
  isActiveSearchPage?: boolean;
  onPageDimensions?: (pageNumber: number, width: number, height: number) => void;
  onCropDetected?: (pageNumber: number, crop: CropBox) => void;
  onNavigateToPage?: (pageNumber: number) => void;
}

function applySearchHighlights(
  container: HTMLDivElement,
  query: string,
  isActivePage: boolean
) {
  // Restore any previous marks back to plain text first
  const existingMarks = container.querySelectorAll('mark.pdf-search-highlight');
  existingMarks.forEach((mark) => {
    const parent = mark.parentNode;
    if (parent) {
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parent.normalize();
    }
  });

  const trimmed = query.trim();
  if (!trimmed) return;
  const lowerQuery = trimmed.toLowerCase();

  const spans = container.querySelectorAll('span');
  spans.forEach((span) => {
    const text = span.textContent || '';
    const lowerText = text.toLowerCase();
    if (!lowerText.includes(lowerQuery)) return;

    const fragment = document.createDocumentFragment();
    let cursor = 0;
    let index = lowerText.indexOf(lowerQuery, cursor);
    while (index !== -1) {
      if (index > cursor) {
        fragment.appendChild(document.createTextNode(text.slice(cursor, index)));
      }
      const mark = document.createElement('mark');
      mark.className = isActivePage
        ? 'pdf-search-highlight pdf-search-highlight-active'
        : 'pdf-search-highlight';
      mark.textContent = text.slice(index, index + trimmed.length);
      fragment.appendChild(mark);
      cursor = index + trimmed.length;
      index = lowerText.indexOf(lowerQuery, cursor);
    }
    if (cursor < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(cursor)));
    }
    span.replaceChildren(fragment);
  });
}

function isSafeHref(url: string): boolean {
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export function PageCanvas({
  pdfDocument,
  pageNumber,
  zoomLevel,
  displayScale = 1,
  rotation = 0,
  lightingMode = 'paper',
  smartCrop = false,
  cropBox,
  width,
  height,
  searchQuery = '',
  isActiveSearchPage = false,
  onPageDimensions,
  onCropDetected,
  onNavigateToPage,
}: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const searchStateRef = useRef({ query: searchQuery, isActivePage: isActiveSearchPage });
  const cropBoxRef = useRef<CropBox | undefined>(cropBox);
  const activeTaskRef = useRef<RenderTask | null>(null);
  const [links, setLinks] = useState<LinkAnnotationRect[]>([]);

  useEffect(() => {
    cropBoxRef.current = cropBox;
  }, [cropBox]);

  useEffect(() => {
    searchStateRef.current = { query: searchQuery, isActivePage: isActiveSearchPage };
    if (textLayerRef.current) {
      applySearchHighlights(textLayerRef.current, searchQuery, isActiveSearchPage);
    }
  }, [searchQuery, isActiveSearchPage]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: TextLayer | null = null;
    const abortController = new AbortController();
    const canvas = canvasRef.current;
    const textLayerDiv = textLayerRef.current;

    const renderPage = async () => {
      if (!canvas) return;

      // Wait for any previous cancelled render task on this page to finish winding down
      if (activeTaskRef.current) {
        const prev = activeTaskRef.current;
        prev.cancel();
        try {
          await Promise.race([
            prev.promise,
            new Promise((resolve) => setTimeout(resolve, 150)),
          ]);
        } catch {
          // Ignore cancellation rejection from previous task
        }
        if (activeTaskRef.current === prev) {
          activeTaskRef.current = null;
        }
        if (cancelled) return;
      }

      try {
        const page = await pdfDocument.getPage(pageNumber);
        if (cancelled) return;

        const effectiveRotation = (page.rotate + rotation) % 360;
        const baseViewport = page.getViewport({ scale: 1, rotation: effectiveRotation });
        onPageDimensions?.(pageNumber, baseViewport.width, baseViewport.height);

        let activeCrop = cropBoxRef.current;
        if (smartCrop && onCropDetected && !activeCrop) {
          const detected = await detectPageCropBox(
            page,
            abortController.signal,
            rotation,
            (task) => {
              activeTaskRef.current = task;
            }
          );
          if (cancelled) return;
          cropBoxRef.current = detected;
          onCropDetected(pageNumber, detected);
          activeCrop = detected;
        }

        const fitTransform = smartCrop
          ? computeContentFitTransform(activeCrop, baseViewport.width * zoomLevel, baseViewport.height * zoomLevel)
          : { contentScale: 1, offsetX: 0, offsetY: 0 };

        const viewport = page.getViewport({
          scale: zoomLevel * fitTransform.contentScale,
          rotation: effectiveRotation,
        });
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        const pixelArea = Math.max(1, viewport.width * viewport.height);
        const maxScaleForBudget = Math.sqrt(MAX_CANVAS_PIXELS / pixelArea);
        const maxScaleForDim = Math.min(
          MAX_CANVAS_DIMENSION / Math.max(1, viewport.width),
          MAX_CANVAS_DIMENSION / Math.max(1, viewport.height)
        );
        const outputScale = Math.max(0.5, Math.min(dpr, maxScaleForBudget, maxScaleForDim));

        const displayWidth = Math.max(1, Math.floor(viewport.width));
        const displayHeight = Math.max(1, Math.floor(viewport.height));
        const backingWidth = Math.max(1, Math.floor(viewport.width * outputScale));
        const backingHeight = Math.max(1, Math.floor(viewport.height * outputScale));

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

        // Render to an offscreen buffer first and blit atomically so zooming/page turns never flash white.
        // Retry if PDF.js collateral-cancels our task while an older task's operator list is aborting.
        for (let attempt = 0; attempt < MAX_RENDER_RETRIES; attempt++) {
          if (cancelled) return;

          const offscreen = document.createElement('canvas');
          offscreen.width = backingWidth;
          offscreen.height = backingHeight;
          let succeeded = false;
          try {
            const offscreenCtx = offscreen.getContext('2d');
            if (!offscreenCtx || cancelled) return;

            renderTask = page.render({
              canvas: offscreen,
              canvasContext: offscreenCtx,
              viewport,
              transform,
            });
            activeTaskRef.current = renderTask;

            await renderTask.promise;
            if (activeTaskRef.current === renderTask) {
              activeTaskRef.current = null;
            }
            if (cancelled) return;

            canvas.width = backingWidth;
            canvas.height = backingHeight;
            canvas.style.width = `${displayWidth}px`;
            canvas.style.height = `${displayHeight}px`;
            const visibleCtx = canvas.getContext('2d');
            if (!visibleCtx || cancelled) return;
            visibleCtx.fillStyle = '#ffffff';
            visibleCtx.fillRect(0, 0, backingWidth, backingHeight);
            visibleCtx.drawImage(offscreen, 0, 0);
            succeeded = true;
          } catch (renderError: unknown) {
            if (cancelled) return;
            if (
              getErrorName(renderError) === 'RenderingCancelledException' &&
              attempt + 1 < MAX_RENDER_RETRIES
            ) {
              await new Promise((resolve) => setTimeout(resolve, 60));
              continue;
            }
            throw renderError;
          } finally {
            if (activeTaskRef.current === renderTask) {
              activeTaskRef.current = null;
            }
            offscreen.width = 0;
            offscreen.height = 0;
          }
          if (succeeded) break;
        }

        // Lazily render selectable text layer after the canvas paints (skip empty scanned pages)
        if (textLayerDiv) {
          textLayerDiv.replaceChildren();
          const textContent = await page.getTextContent();
          if (cancelled) return;

          if (textContent.items.length > 0) {
            textLayerDiv.style.setProperty('--scale-factor', String(viewport.scale));
            textLayer = new TextLayer({
              textContentSource: textContent,
              container: textLayerDiv,
              viewport,
            });
            await textLayer.render();
            if (cancelled) return;
            applySearchHighlights(
              textLayerDiv,
              searchStateRef.current.query,
              searchStateRef.current.isActivePage
            );
          }
        }

        // Lazily extract clickable link annotations for this visible page
        const annotations = await page.getAnnotations({ intent: 'display' });
        if (cancelled) return;

        const nextLinks: LinkAnnotationRect[] = [];
        for (let i = 0; i < annotations.length; i++) {
          const annot = annotations[i] as {
            subtype?: string;
            rect?: number[];
            url?: string;
            unsafeUrl?: string;
            dest?: string | unknown[];
            title?: string;
          };
          if (annot.subtype !== 'Link' || !annot.rect || annot.rect.length !== 4) {
            continue;
          }

          const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annot.rect);
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const rectWidth = Math.abs(x2 - x1);
          const rectHeight = Math.abs(y2 - y1);

          const rawUrl = annot.url || annot.unsafeUrl;
          if (rawUrl && isSafeHref(rawUrl)) {
            nextLinks.push({
              id: `${pageNumber}-link-${i}`,
              left,
              top,
              width: rectWidth,
              height: rectHeight,
              href: rawUrl,
              title: annot.title || rawUrl,
            });
          } else if (annot.dest) {
            try {
              const explicitDest =
                typeof annot.dest === 'string'
                  ? await pdfDocument.getDestination(annot.dest)
                  : annot.dest;
              if (cancelled) return;
              if (Array.isArray(explicitDest) && explicitDest[0]) {
                const pageIndex = await pdfDocument.getPageIndex(
                  explicitDest[0] as Parameters<PDFDocumentProxy['getPageIndex']>[0]
                );
                if (cancelled) return;
                nextLinks.push({
                  id: `${pageNumber}-dest-${i}`,
                  left,
                  top,
                  width: rectWidth,
                  height: rectHeight,
                  destPage: pageIndex + 1,
                  title: `Go to page ${pageIndex + 1}`,
                });
              }
            } catch {
              // Ignore unresolvable internal destinations
            }
          }
        }
        if (!cancelled) {
          setLinks(nextLinks);
        }
      } catch (error: unknown) {
        if (cancelled || getErrorName(error) === 'RenderingCancelledException') {
          return;
        }
        console.error(`Error rendering page ${pageNumber}:`, error);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      abortController.abort();
      if (renderTask) {
        renderTask.cancel();
        renderTask = null;
      }
      if (textLayer) {
        textLayer.cancel();
        textLayer = null;
      }
    };
  }, [pdfDocument, pageNumber, zoomLevel, rotation, onPageDimensions, smartCrop, onCropDetected]);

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

  const fitTransform = smartCrop
    ? computeContentFitTransform(cropBox, width, height)
    : { contentScale: 1, offsetX: 0, offsetY: 0 };
  const contentWidth = width * fitTransform.contentScale;
  const contentHeight = height * fitTransform.contentScale;

  const frameStyle = {
    width: width > 0 ? `${Math.floor(width)}px` : undefined,
    height: height > 0 ? `${Math.floor(height)}px` : undefined,
    transform: Math.abs(displayScale - 1) > 0.001 ? `scale(${displayScale})` : undefined,
    transformOrigin: 'top left',
    filter: LIGHTING_FILTERS[lightingMode],
  };

  const innerStyle = {
    width: contentWidth > 0 ? `${Math.floor(contentWidth)}px` : undefined,
    height: contentHeight > 0 ? `${Math.floor(contentHeight)}px` : undefined,
    left: fitTransform.offsetX !== 0 ? `${fitTransform.offsetX}px` : undefined,
    top: fitTransform.offsetY !== 0 ? `${fitTransform.offsetY}px` : undefined,
  };

  return (
    <div
      className="relative bg-white shadow-lg overflow-hidden"
      data-lighting-mode={lightingMode}
      data-content-scale={fitTransform.contentScale.toFixed(3)}
      style={frameStyle}
    >
      <div className="relative" style={innerStyle}>
        <canvas
          ref={canvasRef}
          className="block"
          style={{
            width: contentWidth > 0 ? `${Math.floor(contentWidth)}px` : undefined,
            height: contentHeight > 0 ? `${Math.floor(contentHeight)}px` : undefined,
          }}
          role="img"
          aria-label={`PDF page ${pageNumber}`}
        />
        <div ref={textLayerRef} className="pdf-text-layer" />
        {links.length > 0 && (
          <div className="pdf-annotation-layer">
            {links.map((link) =>
              link.href ? (
                <a
                  key={link.id}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.title}
                  aria-label={link.title}
                  style={{
                    left: `${link.left}px`,
                    top: `${link.top}px`,
                    width: `${link.width}px`,
                    height: `${link.height}px`,
                  }}
                />
              ) : (
                <a
                  key={link.id}
                  href={`#page-${link.destPage}`}
                  title={link.title}
                  aria-label={link.title}
                  onClick={(e) => {
                    e.preventDefault();
                    if (link.destPage) {
                      onNavigateToPage?.(link.destPage);
                    }
                  }}
                  style={{
                    left: `${link.left}px`,
                    top: `${link.top}px`,
                    width: `${link.width}px`,
                    height: `${link.height}px`,
                  }}
                />
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
