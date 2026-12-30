import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PageCanvas } from './PageCanvas';
import { usePageDimensions } from '../hooks/usePageDimensions';
import { useIdlePrefetch } from '../hooks/useIdlePrefetch';
import { getVisiblePageRange } from '../utils/pagination';
import type { LightingMode } from '../types';

const RENDER_BUFFER_PAGES = 2;
const ZOOM_DEBOUNCE_MS = 150;
const MIN_ZOOM = 0.1;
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
  rotation?: number;
  scrollMode: 'horizontal' | 'vertical';
  lightingMode?: LightingMode;
  coverOffset?: boolean;
  rollingTurn?: boolean;
  smartCrop?: boolean;
  edgeTapZones?: boolean;
  onPageChange: (page: number) => void;
  onZoomChange?: (zoom: number) => void;
  onToggleToolbar?: () => void;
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
  rotation = 0,
  scrollMode,
  lightingMode = 'paper',
  coverOffset = false,
  rollingTurn = false,
  smartCrop = false,
  edgeTapZones = false,
  onPageChange,
  onZoomChange,
  onToggleToolbar,
  jumpRequest,
  searchQuery = '',
  activeSearchPage = null,
  viewportDimensions: _viewportDimensions,
}: PdfViewerProps) {
  void _viewportDimensions;
  const containerRef = useRef<HTMLDivElement>(null);
  const currentPageRef = useRef(currentPage);
  const ignoreObserverUntilRef = useRef(0);
  const {
    getPageSize,
    registerPageSize,
    ensurePageSize,
    getCropBox,
    registerCropBox,
  } = usePageDimensions(pdfDocument, rotation);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);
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

  // Track actually intersecting pages so no visible page on screen can ever remain unmounted
  const [intersectingPages, setIntersectingPages] = useState<number[]>([]);

  // Virtualize pages: always mount every currently-intersecting page plus a small buffer
  // around currentPage, while evicting far-offscreen canvases to keep memory low.
  const mountedPages = useMemo(() => {
    const range = getVisiblePageRange(
      currentPage,
      pagesPerView,
      RENDER_BUFFER_PAGES,
      pdfDocument.numPages
    );
    const set = new Set<number>();
    for (const p of intersectingPages) {
      if (p >= 1 && p <= pdfDocument.numPages) {
        set.add(p);
      }
    }
    for (let p = range.start; p <= range.end; p++) {
      set.add(p);
    }
    return set;
  }, [currentPage, pagesPerView, pdfDocument.numPages, intersectingPages]);

  // Set up intersection observer scoped to the scroll container with zoom-safe thresholds
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const visiblePages = new Map<number, { ratio: number; area: number }>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const pageNum = parseInt(entry.target.getAttribute('data-page-number') || '0', 10);
          if (!pageNum) continue;

          if (entry.isIntersecting) {
            const rect = entry.intersectionRect;
            visiblePages.set(pageNum, {
              ratio: entry.intersectionRatio,
              area: rect.width * rect.height,
            });
          } else {
            visiblePages.delete(pageNum);
          }
        }

        // Always keep mountedPages synced with actually intersecting pages
        const nextIntersecting = Array.from(visiblePages.keys()).sort((a, b) => a - b);
        setIntersectingPages((prev) => {
          if (
            prev.length === nextIntersecting.length &&
            prev.every((val, idx) => val === nextIntersecting[idx])
          ) {
            return prev;
          }
          return nextIntersecting;
        });

        // Do not let async observer callbacks override an intentional programmatic page turn
        if (performance.now() < ignoreObserverUntilRef.current) return;
        if (visiblePages.size === 0) return;

        // Prefer the earliest (leftmost/topmost) fully visible page so side-by-side spreads
        // never bounce to the right-hand page due to subpixel rounding.
        let bestFullPage: number | null = null;
        for (const [pageNum, metrics] of visiblePages.entries()) {
          if (metrics.ratio >= 0.95) {
            if (bestFullPage === null || pageNum < bestFullPage) {
              bestFullPage = pageNum;
            }
          }
        }

        if (bestFullPage !== null) {
          onPageChange(bestFullPage);
          return;
        }

        // When zoomed larger than the viewport (no page >= 95% visible), pick largest visible area
        let bestPage = 1;
        let bestArea = -1;
        for (const [pageNum, metrics] of visiblePages.entries()) {
          if (metrics.area > bestArea || (metrics.area === bestArea && pageNum < bestPage)) {
            bestArea = metrics.area;
            bestPage = pageNum;
          }
        }

        onPageChange(bestPage);
      },
      {
        root: container,
        threshold: [0, 0.1, 0.25, 0.5, 0.75, 0.95, 1],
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
        // Guard against IntersectionObserver overwriting currentPage immediately after
        // programmatic navigation (e.g. near the end of the PDF or with container padding).
        ignoreObserverUntilRef.current = performance.now() + 250;
        currentPageRef.current = clamped;

        const containerStyle = window.getComputedStyle(container);
        const padLeft = parseFloat(containerStyle.paddingLeft) || 0;
        const padTop = parseFloat(containerStyle.paddingTop) || 0;

        if (scrollMode === 'horizontal') {
          container.scrollTo({
            left: Math.max(0, targetElement.offsetLeft - padLeft),
            behavior: 'instant',
          });
        } else {
          container.scrollTo({
            top: Math.max(0, targetElement.offsetTop - padTop),
            behavior: 'instant',
          });
        }
        onPageChange(clamped);
      }
    },
    [pdfDocument.numPages, onPageChange, scrollMode]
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
      const activePage = currentPageRef.current;
      const spreadStep = rollingTurn ? 1 : Math.max(1, pagesPerView);

      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        targetPage = Math.max(activePage - 1, 1);
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        targetPage = Math.min(activePage + 1, pdfDocument.numPages);
      } else if (event.key === 'PageUp' || (event.key === ' ' && event.shiftKey)) {
        targetPage = Math.max(activePage - spreadStep, 1);
      } else if (event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey)) {
        targetPage = Math.min(activePage + spreadStep, pdfDocument.numPages);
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
  }, [pagesPerView, rollingTurn, pdfDocument.numPages, scrollToPage]);

  const handleContainerClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('a, button, input, textarea, select')) return;
      if (window.getSelection()?.toString()) return;

      if (edgeTapZones && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const relativeX = (event.clientX - rect.left) / Math.max(1, rect.width);
        const spreadStep = rollingTurn ? 1 : Math.max(1, pagesPerView);
        if (relativeX <= 0.15) {
          scrollToPage(Math.max(1, currentPageRef.current - spreadStep));
          return;
        }
        if (relativeX >= 0.85) {
          scrollToPage(Math.min(pdfDocument.numPages, currentPageRef.current + spreadStep));
          return;
        }
      }

      onToggleToolbar?.();
    },
    [edgeTapZones, rollingTurn, pagesPerView, pdfDocument.numPages, scrollToPage, onToggleToolbar]
  );

  return (
    <div
      ref={containerRef}
      data-pdf-viewer-container
      onClick={handleContainerClick}
      className={`
        flex gap-1 p-2.5 h-screen w-full bg-gray-900 scroll-smooth
        ${scrollMode === 'horizontal' ? 'flex-row overflow-x-auto overflow-y-hidden items-center' : 'flex-col overflow-y-auto overflow-x-auto'}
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
        // Keep the standard Letter/A4 page frame size; smartCrop enlarges content inside it
        const scaledWidth = baseSize.width * zoomLevel;
        const scaledHeight = baseSize.height * zoomLevel;
        const renderWidth = baseSize.width * renderZoom;
        const renderHeight = baseSize.height * renderZoom;
        const displayScale = renderZoom > 0 ? zoomLevel / renderZoom : 1;
        const shouldMount = mountedPages.has(pageNum);

        return (
          <div
            key={pageNum}
            data-page-number={pageNum}
            className={`flex-shrink-0 flex items-start justify-start relative overflow-hidden ${
              scrollMode === 'vertical' ? 'mx-auto' : ''
            }`}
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
                rotation={rotation}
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
