import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PageCanvas } from './PageCanvas';
import { usePageDimensions } from '../hooks/usePageDimensions';
import { useIdlePrefetch } from '../hooks/useIdlePrefetch';
import { getVisiblePageRange } from '../utils/pagination';
import type { LightingMode } from '../types';

const RENDER_BUFFER_PAGES = 2;
const ZOOM_DEBOUNCE_MS = 150;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

export interface JumpRequest {
  page: number;
  id: number;
}

interface PdfViewerProps {
  pdfDocument: PDFDocumentProxy;
  pagesPerView: number;
  currentPage: number;
  zoomLevel: number;
  scrollMode: 'horizontal' | 'vertical';
  lightingMode?: LightingMode;
  coverOffset?: boolean;
  rollingTurn?: boolean;
  smartCrop?: boolean;
  onPageChange: (page: number) => void;
  onZoomChange?: (zoom: number) => void;
  jumpRequest?: JumpRequest | null;
  searchQuery?: string;
  activeSearchPage?: number | null;
  viewportDimensions: { width: number; height: number };
}

export function PdfViewer({
  pdfDocument,
  pagesPerView,
  currentPage,
  zoomLevel,
  scrollMode,
  lightingMode = 'paper',
  coverOffset = false,
  rollingTurn = false,
  smartCrop = false,
  onPageChange,
  onZoomChange,
  jumpRequest,
  searchQuery = '',
  activeSearchPage = null,
  viewportDimensions: _viewportDimensions,
}: PdfViewerProps) {
  void _viewportDimensions;
  const containerRef = useRef<HTMLDivElement>(null);
  const {
    getPageSize,
    registerPageSize,
    ensurePageSize,
    getCropBox,
    registerCropBox,
  } = usePageDimensions(pdfDocument);
  useIdlePrefetch(pdfDocument, currentPage, ensurePageSize);
  const [debouncedZoom, setDebouncedZoom] = useState<{ doc: PDFDocumentProxy; zoom: number }>(() => ({
    doc: pdfDocument,
    zoom: zoomLevel,
  }));
  // Immediately sync renderZoom when switching documents to avoid a 150ms scale snap
  const renderZoom = debouncedZoom.doc === pdfDocument ? debouncedZoom.zoom : zoomLevel;
  const pendingScrollAdjustRef = useRef<{
    ratio: number;
    pointerX: number;
    pointerY: number;
    prevScrollLeft: number;
    prevScrollTop: number;
  } | null>(null);

  // Debounce crisp PDF.js re-rendering while CSS transform handles smooth 60fps zoom
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedZoom({ doc: pdfDocument, zoom: zoomLevel });
    }, ZOOM_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [pdfDocument, zoomLevel]);

  // Apply cursor-anchored scroll adjustment after zoom updates
  useEffect(() => {
    const container = containerRef.current;
    const pending = pendingScrollAdjustRef.current;
    if (!container || !pending) return;
    pendingScrollAdjustRef.current = null;

    const nextScrollLeft = (pending.prevScrollLeft + pending.pointerX) * pending.ratio - pending.pointerX;
    const nextScrollTop = (pending.prevScrollTop + pending.pointerY) * pending.ratio - pending.pointerY;
    container.scrollTo({
      left: Math.max(0, nextScrollLeft),
      top: Math.max(0, nextScrollTop),
      behavior: 'instant',
    });
  }, [zoomLevel]);

  // Support Ctrl+Wheel / trackpad pinch zoom centered on cursor,
  // and translate vertical wheel scrolling to horizontal scrolling in horizontal mode.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        if (!onZoomChange) return;
        event.preventDefault();

        const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomLevel * factor));
        if (Math.abs(nextZoom - zoomLevel) < 0.001) return;

        const rect = container.getBoundingClientRect();
        pendingScrollAdjustRef.current = {
          ratio: nextZoom / zoomLevel,
          pointerX: event.clientX - rect.left,
          pointerY: event.clientY - rect.top,
          prevScrollLeft: container.scrollLeft,
          prevScrollTop: container.scrollTop,
        };
        onZoomChange(nextZoom);
        return;
      }

      if (scrollMode === 'horizontal' && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        container.scrollBy({ left: event.deltaY, behavior: 'instant' });
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [zoomLevel, onZoomChange, scrollMode]);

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

  const scrollToPage = useCallback(
    (targetPage: number) => {
      const container = containerRef.current;
      if (!container) return;
      const clamped = Math.max(1, Math.min(pdfDocument.numPages, targetPage));
      const targetElement = container.querySelector<HTMLElement>(
        `[data-page-number="${clamped}"]`
      );
      if (targetElement) {
        targetElement.scrollIntoView({
          block: 'start',
          inline: 'start',
          behavior: 'instant',
        });
        onPageChange(clamped);
      }
    },
    [pdfDocument.numPages, onPageChange]
  );

  // Execute imperative jump requests triggered by toolbar or search
  useEffect(() => {
    if (!jumpRequest) return;
    scrollToPage(jumpRequest.page);
  }, [jumpRequest, scrollToPage]);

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
      const spreadStep = rollingTurn ? 1 : Math.max(1, pagesPerView);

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
        scrollToPage(targetPage);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentPage, pagesPerView, rollingTurn, pdfDocument.numPages, scrollToPage]);

  return (
    <div
      ref={containerRef}
      data-pdf-viewer-container
      className={`
        flex gap-1 p-2.5 h-screen w-full bg-gray-900 scroll-smooth
        ${scrollMode === 'horizontal' ? 'flex-row overflow-x-auto overflow-y-hidden items-center' : 'flex-col overflow-y-auto overflow-x-hidden items-stretch'}
      `}
    >
      {coverOffset && scrollMode === 'horizontal' && (() => {
        const firstPageSize = getPageSize(1);
        return (
          <div
            data-cover-spacer="true"
            aria-hidden="true"
            className="flex-shrink-0"
            style={{
              width: `${Math.floor(firstPageSize.width * zoomLevel)}px`,
              height: `${Math.floor(firstPageSize.height * zoomLevel)}px`,
            }}
          />
        );
      })()}
      {pagesToRender.map((pageNum) => {
        const baseSize = getPageSize(pageNum);
        const cropBox = smartCrop ? getCropBox(pageNum) : undefined;
        const visibleWidthFactor = cropBox ? Math.max(0.3, 1 - cropBox.left - cropBox.right) : 1;
        const visibleHeightFactor = cropBox ? Math.max(0.3, 1 - cropBox.top - cropBox.bottom) : 1;
        const scaledWidth = baseSize.width * zoomLevel * visibleWidthFactor;
        const scaledHeight = baseSize.height * zoomLevel * visibleHeightFactor;
        const renderWidth = baseSize.width * renderZoom;
        const renderHeight = baseSize.height * renderZoom;
        const displayScale = renderZoom > 0 ? zoomLevel / renderZoom : 1;
        const shouldMount = mountedPages.has(pageNum);

        return (
          <div
            key={pageNum}
            data-page-number={pageNum}
            className="flex-shrink-0 flex items-start justify-start relative overflow-hidden"
            style={{
              width: `${Math.floor(scaledWidth)}px`,
              height: `${Math.floor(scaledHeight)}px`,
            }}
          >
            {shouldMount ? (
              <PageCanvas
                pdfDocument={pdfDocument}
                pageNumber={pageNum}
                zoomLevel={renderZoom}
                displayScale={displayScale}
                lightingMode={lightingMode}
                smartCrop={smartCrop}
                cropBox={cropBox}
                width={renderWidth}
                height={renderHeight}
                searchQuery={searchQuery}
                isActiveSearchPage={activeSearchPage === pageNum}
                onPageDimensions={registerPageSize}
                onCropDetected={registerCropBox}
                onNavigateToPage={scrollToPage}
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
