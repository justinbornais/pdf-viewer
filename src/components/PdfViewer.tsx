import { useEffect, useState, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PageCanvas } from './PageCanvas';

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
  const [pageWidth, setPageWidth] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Calculate proportional page dimensions from zoom level
  useEffect(() => {
    let cancelled = false;
    const calculateDimensions = async () => {
      const page = await pdfDocument.getPage(1);
      if (cancelled) return;
      const viewport = page.getViewport({ scale: zoomLevel });
      setPageWidth(viewport.width);
      setPageHeight(viewport.height);
    };

    void calculateDimensions();
    return () => {
      cancelled = true;
    };
  }, [pdfDocument, zoomLevel]);

  // Generate array of all page numbers to render
  const pagesToRender = [];
  for (let i = 1; i <= pdfDocument.numPages; i++) {
    pagesToRender.push(i);
  }

  // Set up intersection observer for page changes
  useEffect(() => {
    if (!containerRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Find the first (leftmost/topmost) intersecting page
        const visiblePages = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => ({
            pageNum: parseInt(entry.target.getAttribute('data-page-number') || '1'),
            target: entry.target as HTMLElement,
          }))
          .sort((a, b) => a.pageNum - b.pageNum);

        if (visiblePages.length > 0) {
          onPageChange(visiblePages[0].pageNum);
        }
      },
      { threshold: 0.5 }
    );

    const canvases = containerRef.current.querySelectorAll('[data-page-number]');
    canvases.forEach((canvas) => observer.observe(canvas));

    return () => observer.disconnect();
  }, [pagesToRender, onPageChange]);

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
      {pagesToRender.map((pageNum) => (
        <div
          key={pageNum}
          data-page-number={pageNum}
          className="flex-shrink-0 flex items-center justify-center"
        >
          <PageCanvas
            pdfDocument={pdfDocument}
            pageNumber={pageNum}
            zoomLevel={zoomLevel}
            width={pageWidth}
            height={pageHeight}
          />
        </div>
      ))}
    </div>
  );
}
