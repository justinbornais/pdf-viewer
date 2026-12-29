import { useEffect, useMemo, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PageCanvas } from './PageCanvas';
import { usePageDimensions } from '../hooks/usePageDimensions';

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

  // Handle keyboard navigation for arrow keys
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!containerRef.current) return;

      let targetPage: number | null = null;
      const pageAdvance = Math.min(pagesPerView, 1);

      // Arrow keys: Left/Up = previous page (decrement), Right/Down = next page (increment)
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        targetPage = Math.max(currentPage - pageAdvance, 1);
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        targetPage = Math.min(currentPage + pageAdvance, pdfDocument.numPages);
      }

      console.log(`Key pressed: ${event.key}, target page: ${targetPage}, current page: ${currentPage}, pages per view: ${pagesPerView}`);

      if (targetPage !== null) {
        event.preventDefault();
        
        // Find the target page element
        const targetElement = containerRef.current.querySelector(`[data-page-number="${targetPage}"]`);
        if (targetElement) {
          // Temporarily disable smooth scrolling for instant navigation
          const container = containerRef.current;
          const originalScrollBehavior = container.style.scrollBehavior;
          container.style.scrollBehavior = 'auto';
          
          // Scroll to the target page instantly
          targetElement.scrollIntoView({ block: 'start', inline: 'start' });
          
          // Restore smooth scrolling after a brief delay
          setTimeout(() => {
            container.style.scrollBehavior = originalScrollBehavior;
          }, 0);

          // Update current page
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

        return (
          <div
            key={pageNum}
            data-page-number={pageNum}
            className="flex-shrink-0 flex items-center justify-center"
            style={{
              width: `${Math.floor(scaledWidth)}px`,
              height: `${Math.floor(scaledHeight)}px`,
            }}
          >
            <PageCanvas
              pdfDocument={pdfDocument}
              pageNumber={pageNum}
              zoomLevel={zoomLevel}
              width={scaledWidth}
              height={scaledHeight}
              onPageDimensions={registerPageSize}
            />
          </div>
        );
      })}
    </div>
  );
}
