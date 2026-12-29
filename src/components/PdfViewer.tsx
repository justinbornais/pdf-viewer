import { useEffect, useMemo, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PageCanvas } from './PageCanvas';
import { usePageDimensions } from '../hooks/usePageDimensions';
import { getVisiblePageRange } from '../utils/pagination';

const RENDER_BUFFER_PAGES = 2;

interface PdfViewerProps {
  pdfDocument: PDFDocumentProxy;
  pagesPerView: number;
  currentPage: number;
  zoomLevel: number;
  scrollMode: 'horizontal' | 'vertical';
  onPageChange: (page: number) => void;
  viewportDimensions: { width: number; height: number };
}

export function PdfViewer({
  pdfDocument,
  pagesPerView,
  currentPage,
  zoomLevel,
  scrollMode,
  onPageChange,
  viewportDimensions: _viewportDimensions,
}: PdfViewerProps) {
  void _viewportDimensions;
  const containerRef = useRef<HTMLDivElement>(null);
  const { getPageSize, registerPageSize } = usePageDimensions(pdfDocument);

  // Memoize page number array so observers are not recreated on every render
  const pagesToRender = useMemo(
    () => Array.from({ length: pdfDocument.numPages }, (_, idx) => idx + 1),
    [pdfDocument.numPages]
  );

  // Virtualize pages: mount only the visible spread plus a small buffer window
  // (capped to a bounded count) so offscreen canvases release GPU/CPU memory.
  const mountedPages = useMemo(() => {
    const range = getVisiblePageRange(
      currentPage,
      pagesPerView,
      RENDER_BUFFER_PAGES,
      pdfDocument.numPages
    );
    const maxMounted = Math.max(7, pagesPerView + RENDER_BUFFER_PAGES * 2 + 2);
    const set = new Set<number>();
    for (let p = range.start; p <= range.end && set.size < maxMounted; p++) {
      set.add(p);
    }
    return set;
  }, [currentPage, pagesPerView, pdfDocument.numPages]);

  // Set up intersection observer scoped to the scroll container with zoom-safe thresholds
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const visibleRatios = new Map<number, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const pageNum = parseInt(entry.target.getAttribute('data-page-number') || '0', 10);
          if (!pageNum) continue;

          if (entry.isIntersecting) {
            // Use visible pixel area relative to container so zoomed pages larger than
            // the viewport still track accurately.
            const rect = entry.intersectionRect;
            visibleRatios.set(pageNum, rect.width * rect.height);
          } else {
            visibleRatios.delete(pageNum);
          }
        }

        if (visibleRatios.size === 0) return;

        let bestPage = 1;
        let bestArea = -1;
        for (const [pageNum, area] of visibleRatios.entries()) {
          if (area > bestArea || (area === bestArea && pageNum < bestPage)) {
            bestArea = area;
            bestPage = pageNum;
          }
        }

        onPageChange(bestPage);
      },
      {
        root: container,
        threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
      }
    );

    const pageElements = container.querySelectorAll('[data-page-number]');
    pageElements.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, [pdfDocument, pagesToRender, onPageChange]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container) return;

      // Ignore keystrokes when typing in inputs or using system shortcuts
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.altKey || event.metaKey || event.ctrlKey) {
        return;
      }

      let targetPage: number | null = null;
      const spreadStep = Math.max(1, pagesPerView);

      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        targetPage = Math.max(currentPage - 1, 1);
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        targetPage = Math.min(currentPage + 1, pdfDocument.numPages);
      } else if (event.key === 'PageUp') {
        targetPage = Math.max(currentPage - spreadStep, 1);
      } else if (event.key === 'PageDown') {
        targetPage = Math.min(currentPage + spreadStep, pdfDocument.numPages);
      } else if (event.key === 'Home') {
        targetPage = 1;
      } else if (event.key === 'End') {
        targetPage = pdfDocument.numPages;
      }

      if (targetPage !== null) {
        event.preventDefault();

        const targetElement = container.querySelector<HTMLElement>(
          `[data-page-number="${targetPage}"]`
        );
        if (targetElement) {
          targetElement.scrollIntoView({
            block: 'start',
            inline: 'start',
            behavior: 'instant',
          });
          onPageChange(targetPage);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentPage, pagesPerView, pdfDocument.numPages, onPageChange]);

  return (
    <div
      ref={containerRef}
      data-pdf-viewer-container
      className={`
        flex gap-1 p-2.5 h-screen w-full bg-gray-900 scroll-smooth
        ${scrollMode === 'horizontal' ? 'flex-row overflow-x-auto overflow-y-hidden items-center' : 'flex-col overflow-y-auto overflow-x-hidden items-stretch'}
      `}
    >
      {pagesToRender.map((pageNum) => {
        const baseSize = getPageSize(pageNum);
        const scaledWidth = baseSize.width * zoomLevel;
        const scaledHeight = baseSize.height * zoomLevel;
        const shouldMount = mountedPages.has(pageNum);

        return (
          <div
            key={pageNum}
            data-page-number={pageNum}
            className="flex-shrink-0 flex items-center justify-center relative"
            style={{
              width: `${Math.floor(scaledWidth)}px`,
              height: `${Math.floor(scaledHeight)}px`,
            }}
          >
            {shouldMount ? (
              <PageCanvas
                pdfDocument={pdfDocument}
                pageNumber={pageNum}
                zoomLevel={zoomLevel}
                width={scaledWidth}
                height={scaledHeight}
                onPageDimensions={registerPageSize}
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-full h-full bg-gray-800/60 border border-gray-700/40 shadow-sm flex items-center justify-center text-gray-500 text-sm select-none"
              >
                Page {pageNum}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
