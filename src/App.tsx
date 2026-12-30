import { useState, useEffect, useCallback, useRef, type DragEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import './config/pdfjs'; // Initialize PDF.js
import { PdfLoader } from './components/PdfLoader';
import { PdfViewer, type JumpRequest } from './components/PdfViewer';
import { Toolbar } from './components/Toolbar';
import { SearchBar } from './components/SearchBar';
import { calculatePagesPerView } from './utils/layout';
import { loadPdfFromUrl, loadPdfFromFile } from './utils/pdfLoader';
import { downloadPdf, getFilenameFromUrl } from './utils/download';
import { getErrorMessage, getErrorName } from './utils/errors';
import {
  loadLastPage,
  loadPreferences,
  saveLastPage,
  savePreferences,
} from './utils/storage';
import { useResizeObserver } from './hooks/useResizeObserver';
import { useWakeLock } from './hooks/useWakeLock';
import type { FitMode, LightingMode } from './types';

const LIGHTING_ORDER: LightingMode[] = ['paper', 'off-white', 'warm', 'dark'];
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;
const CONTAINER_PADDING = 20; // Matches p-2.5 (10px * 2) in PdfViewer
const PAGE_GAP = 4; // Matches gap-1 (4px) in PdfViewer

function computeFitToPagesZoom(
  pageWidth: number,
  pageHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  pageCount: number = 1
): number {
  const count = Math.max(1, pageCount);
  const totalGaps = PAGE_GAP * (count - 1);
  const availableWidth = Math.max(100, viewportWidth - CONTAINER_PADDING - totalGaps);
  const availableHeight = Math.max(100, viewportHeight - CONTAINER_PADDING);
  return Math.max(
    MIN_ZOOM,
    Math.min(MAX_ZOOM, availableWidth / (pageWidth * count), availableHeight / pageHeight)
  );
}

function computeFitToWidthZoom(pageWidth: number, viewportWidth: number): number {
  const availableWidth = Math.max(100, viewportWidth - CONTAINER_PADDING);
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, availableWidth / pageWidth));
}

function getTargetPageCount(fitMode: FitMode): number | null {
  if (fitMode === 'page') return 1;
  if (fitMode === 'two-pages') return 2;
  if (fitMode === 'three-pages') return 3;
  return null;
}

function App() {
  const [initialPrefs] = useState(() => loadPreferences());
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
  const [pdfFilename, setPdfFilename] = useState('document.pdf');
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [fitMode, setFitMode] = useState<FitMode>(initialPrefs.fitMode);
  const [scrollMode, setScrollMode] = useState<'horizontal' | 'vertical'>(initialPrefs.scrollMode);
  const [viewportDimensions, setViewportDimensions] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const [pagesPerView, setPagesPerView] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [pageAspectRatio, setPageAspectRatio] = useState(0.707); // Default A4 ratio
  const [jumpRequest, setJumpRequest] = useState<JumpRequest | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [isToolbarVisible, setIsToolbarVisible] = useState(true);
  const [isToolbarPinned, setIsToolbarPinned] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockEnabled, setWakeLockEnabled] = useState(initialPrefs.wakeLockEnabled);
  const [lightingMode, setLightingMode] = useState<LightingMode>(initialPrefs.lightingMode);
  const [coverOffset, setCoverOffset] = useState(initialPrefs.coverOffset);
  const [rollingTurn, setRollingTurn] = useState(initialPrefs.rollingTurn);
  const [smartCrop, setSmartCrop] = useState(initialPrefs.smartCrop);
  const [edgeTapZones, setEdgeTapZones] = useState(initialPrefs.edgeTapZones);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const textCacheRef = useRef<Map<number, string>>(new Map());
  useWakeLock(wakeLockEnabled && Boolean(pdfDocument));
  const pdfDocumentRef = useRef<PDFDocumentProxy | null>(null);
  const fitReferencePageRef = useRef(1);
  const jumpIdRef = useRef(0);

  // Persist user preferences in localStorage
  useEffect(() => {
    savePreferences({
      lightingMode,
      scrollMode,
      fitMode: fitMode === 'custom' ? initialPrefs.fitMode : fitMode,
      coverOffset,
      rollingTurn,
      smartCrop,
      wakeLockEnabled,
      edgeTapZones,
    });
  }, [
    lightingMode,
    scrollMode,
    fitMode,
    coverOffset,
    rollingTurn,
    smartCrop,
    wakeLockEnabled,
    edgeTapZones,
    initialPrefs.fitMode,
  ]);

  // Persist last-viewed page per document filename
  useEffect(() => {
    if (!pdfDocument) return;
    saveLastPage(pdfFilename, currentPage);
  }, [pdfDocument, pdfFilename, currentPage]);

  // Destroy any active PDFDocumentProxy on unmount
  useEffect(() => {
    return () => {
      if (pdfDocumentRef.current) {
        void pdfDocumentRef.current.destroy();
        pdfDocumentRef.current = null;
      }
    };
  }, []);

  // Handle PDF load
  const handlePdfLoad = useCallback(async (pdf: PDFDocumentProxy, filename: string = 'document.pdf') => {
    const previous = pdfDocumentRef.current;
    pdfDocumentRef.current = pdf;
    if (previous && previous !== pdf) {
      void previous.destroy();
    }

    const savedPage = Math.max(1, Math.min(pdf.numPages, loadLastPage(filename)));
    setPdfDocument(pdf);
    setPdfFilename(filename);
    setCurrentPage(savedPage);
    setRotation(0);
    fitReferencePageRef.current = 1;
    setError(null);
    textCacheRef.current.clear();
    setSearchMatches([]);
    setCurrentMatchIndex(0);

    // Get first page to calculate aspect ratio and initial zoom
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const aspectRatio = viewport.width / viewport.height;
    setPageAspectRatio(aspectRatio);

    // Apply preferred fit mode (defaults to 100% Fit to Page)
    const activeFit = fitMode === 'custom' ? 'page' : fitMode;
    const pageCount = getTargetPageCount(activeFit);
    const initialZoom =
      activeFit === 'width'
        ? computeFitToWidthZoom(viewport.width, window.innerWidth)
        : computeFitToPagesZoom(
            viewport.width,
            viewport.height,
            window.innerWidth,
            window.innerHeight,
            pageCount ?? 1
          );
    setZoomLevel(initialZoom);
    setFitMode(activeFit);

    // Calculate initial pages per view
    const pages = calculatePagesPerView(
      viewportDimensions.width,
      viewportDimensions.height,
      aspectRatio
    );
    setPagesPerView(pages);

    // Restore last-read page or reset scroll position to top-left
    setTimeout(() => {
      if (savedPage > 1) {
        jumpIdRef.current += 1;
        setJumpRequest({ page: savedPage, id: jumpIdRef.current });
      } else {
        const scrollContainer = document.querySelector('[data-pdf-viewer-container]');
        if (scrollContainer) {
          scrollContainer.scrollLeft = 0;
          scrollContainer.scrollTop = 0;
        }
      }
    }, 0);
  }, [viewportDimensions, fitMode]);

  // Handle errors
  const handleError = useCallback((errorMessage: string) => {
    if (pdfDocumentRef.current) {
      void pdfDocumentRef.current.destroy();
      pdfDocumentRef.current = null;
    }
    setError(errorMessage);
    setPdfDocument(null);
  }, []);

  // Handle window resize
  const handleResize = useCallback((width: number, height: number) => {
    setViewportDimensions({ width, height });

    if (pdfDocument && pageAspectRatio) {
      const pages = calculatePagesPerView(width, height, pageAspectRatio);
      setPagesPerView(pages);
    }
  }, [pdfDocument, pageAspectRatio]);

  useResizeObserver(handleResize);

  // Load PDF from URL parameter on mount (URLSearchParams.get already decodes once)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pdfUrl = params.get('pdf');
    if (!pdfUrl) return;

    const controller = new AbortController();
    let cancelled = false;

    loadPdfFromUrl(pdfUrl, controller.signal)
      .then((pdf) => {
        if (cancelled || controller.signal.aborted) {
          void pdf.destroy();
          return;
        }
        return handlePdfLoad(pdf, getFilenameFromUrl(pdfUrl));
      })
      .catch((err: unknown) => {
        if (cancelled || controller.signal.aborted || getErrorName(err) === 'AbortError') {
          return;
        }
        handleError(getErrorMessage(err));
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
    // Run only on initial mount; handlePdfLoad/handleError are stable callbacks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle download
  const handleDownload = useCallback(() => {
    if (pdfDocument) {
      downloadPdf(pdfDocument, pdfFilename).catch((err) => {
        setError(`Download failed: ${err.message}`);
      });
    }
  }, [pdfDocument, pdfFilename]);

  // Close current PDF and return to loader
  const handleClosePdf = useCallback(() => {
    if (pdfDocumentRef.current) {
      void pdfDocumentRef.current.destroy();
      pdfDocumentRef.current = null;
    }
    setPdfDocument(null);
    setPdfFilename('document.pdf');
    setCurrentPage(1);
    setRotation(0);
    setError(null);
    setIsSearchOpen(false);
    setSearchQuery('');
    setSearchMatches([]);
    setCurrentMatchIndex(0);
    textCacheRef.current.clear();
  }, []);

  // Jump to a specific page
  const handleJumpToPage = useCallback((page: number) => {
    jumpIdRef.current += 1;
    setJumpRequest({ page, id: jumpIdRef.current });
  }, []);

  const handleCycleLightingMode = useCallback(() => {
    setLightingMode((prev) => {
      const idx = LIGHTING_ORDER.indexOf(prev);
      return LIGHTING_ORDER[(idx + 1) % LIGHTING_ORDER.length];
    });
  }, []);

  const handleRotate = useCallback(() => {
    setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270);
  }, []);

  // Track browser fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  // Auto-hide toolbar after 2.5s of pointer inactivity while reading
  useEffect(() => {
    if (!pdfDocument || isSearchOpen || isToolbarPinned) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleHide = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setIsToolbarVisible(false);
      }, 2500);
    };

    const reveal = (event: PointerEvent) => {
      // Only auto-reveal on mouse/pen hover movement so touch taps can cleanly toggle visibility
      if (event.pointerType === 'touch') return;
      setIsToolbarVisible(true);
      scheduleHide();
    };

    scheduleHide();
    window.addEventListener('pointermove', reveal, { passive: true });

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('pointermove', reveal);
    };
  }, [pdfDocument, isSearchOpen, isToolbarPinned]);

  // Toggle search bar with Ctrl+F / Cmd+F and fullscreen with F while a PDF is open
  useEffect(() => {
    if (!pdfDocument) return;

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setIsSearchOpen(true);
        setIsToolbarVisible(true);
        return;
      }

      const target = event.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (!inInput && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const lower = event.key.toLowerCase();
        if (lower === 'f') {
          event.preventDefault();
          handleToggleFullscreen();
        } else if (lower === 'r') {
          event.preventDefault();
          handleRotate();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [pdfDocument, handleToggleFullscreen, handleRotate]);

  // Lazily extract & cache per-page text and compute search matches
  useEffect(() => {
    if (!pdfDocument || !isSearchOpen) return;
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      setIsSearching(true);
      const runSearch = async () => {
        const matches: number[] = [];
        for (let pageNum = 1; pageNum <= pdfDocument.numPages; pageNum++) {
          if (cancelled) return;
          let text = textCacheRef.current.get(pageNum);
          if (text === undefined) {
            try {
              const page = await pdfDocument.getPage(pageNum);
              const content = await page.getTextContent();
              text = content.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(' ');
              textCacheRef.current.set(pageNum, text);
            } catch {
              text = '';
            }
          }
          if (text.toLowerCase().includes(trimmed)) {
            matches.push(pageNum);
          }
        }
        if (cancelled) return;
        setSearchMatches(matches);
        setCurrentMatchIndex(0);
        setIsSearching(false);
        if (matches.length > 0) {
          handleJumpToPage(matches[0]);
        }
      };
      void runSearch();
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfDocument, isSearchOpen, searchQuery, handleJumpToPage]);

  const handleSearchQueryChange = useCallback((nextQuery: string) => {
    setSearchQuery(nextQuery);
    if (!nextQuery.trim()) {
      setSearchMatches([]);
      setCurrentMatchIndex(0);
      setIsSearching(false);
    }
  }, []);

  const handleSearchNext = useCallback(() => {
    if (searchMatches.length === 0) return;
    const nextIdx = (currentMatchIndex + 1) % searchMatches.length;
    setCurrentMatchIndex(nextIdx);
    handleJumpToPage(searchMatches[nextIdx]);
  }, [searchMatches, currentMatchIndex, handleJumpToPage]);

  const handleSearchPrev = useCallback(() => {
    if (searchMatches.length === 0) return;
    const prevIdx = (currentMatchIndex - 1 + searchMatches.length) % searchMatches.length;
    setCurrentMatchIndex(prevIdx);
    handleJumpToPage(searchMatches[prevIdx]);
  }, [searchMatches, currentMatchIndex, handleJumpToPage]);

  const handleCloseSearch = useCallback(() => {
    setIsSearchOpen(false);
    setSearchQuery('');
    setSearchMatches([]);
    setCurrentMatchIndex(0);
    setIsSearching(false);
  }, []);

  // Manual zoom changes switch fit mode to custom
  const handleZoomChange = useCallback((nextZoom: number) => {
    setFitMode('custom');
    setZoomLevel(nextZoom);
  }, []);

  // Re-apply active fit mode when viewport dimensions or scroll mode change
  // (using fitReferencePageRef so scrolling past a mixed-orientation page does not jump zoom)
  useEffect(() => {
    if (!pdfDocument || fitMode === 'custom') return;
    let cancelled = false;

    const applyFit = async () => {
      try {
        const refPage = Math.max(1, Math.min(pdfDocument.numPages, fitReferencePageRef.current));
        const page = await pdfDocument.getPage(refPage);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        const pageCount = getTargetPageCount(fitMode);
        const nextZoom =
          fitMode === 'width'
            ? computeFitToWidthZoom(viewport.width, viewportDimensions.width)
            : computeFitToPagesZoom(
                viewport.width,
                viewport.height,
                viewportDimensions.width,
                viewportDimensions.height,
                pageCount ?? 1
              );
        setZoomLevel(nextZoom);
      } catch {
        // Ignore transient lookup errors
      }
    };

    void applyFit();
    return () => {
      cancelled = true;
    };
  }, [pdfDocument, fitMode, rotation, viewportDimensions.width, viewportDimensions.height, scrollMode]);

  // Fit current page to viewport width
  const handleFitToWidth = useCallback(async () => {
    if (!pdfDocument) return;
    fitReferencePageRef.current = currentPage;
    setFitMode('width');
    try {
      const page = await pdfDocument.getPage(currentPage);
      const viewport = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
      setZoomLevel(computeFitToWidthZoom(viewport.width, viewportDimensions.width));
      window.requestAnimationFrame(() => handleJumpToPage(currentPage));
    } catch {
      // Ignore transient page lookup errors
    }
  }, [pdfDocument, currentPage, rotation, viewportDimensions.width, handleJumpToPage]);

  // Fit 1, 2, or 3 pages side-by-side completely within the viewport
  const handleFitToPages = useCallback(
    async (count: 1 | 2 | 3) => {
      if (!pdfDocument) return;
      const mode: FitMode = count === 1 ? 'page' : count === 2 ? 'two-pages' : 'three-pages';
      fitReferencePageRef.current = currentPage;
      setFitMode(mode);
      if (count > 1 && scrollMode !== 'horizontal') {
        setScrollMode('horizontal');
      }
      try {
        const page = await pdfDocument.getPage(currentPage);
        const viewport = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        setZoomLevel(
          computeFitToPagesZoom(
            viewport.width,
            viewport.height,
            viewportDimensions.width,
            viewportDimensions.height,
            count
          )
        );
        window.requestAnimationFrame(() => handleJumpToPage(currentPage));
      } catch {
        // Ignore transient page lookup errors
      }
    },
    [pdfDocument, currentPage, rotation, scrollMode, viewportDimensions.width, viewportDimensions.height, handleJumpToPage]
  );

  const effectivePagesPerView =
    fitMode === 'two-pages' ? 2 : fitMode === 'three-pages' ? 3 : pagesPerView;

  // Support dropping a PDF anywhere on the viewer to open it
  const handleAppDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!pdfDocument) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFile(true);
    }
  }, [pdfDocument]);

  const handleAppDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingFile(false);
  }, []);

  const handleAppDrop = useCallback(
    async (e: DragEvent<HTMLDivElement>) => {
      if (!pdfDocument) return;
      e.preventDefault();
      setIsDraggingFile(false);
      const file = e.dataTransfer.files?.[0];
      if (!file) return;
      try {
        const pdf = await loadPdfFromFile(file);
        await handlePdfLoad(pdf, file.name);
      } catch (err: unknown) {
        handleError(getErrorMessage(err));
      }
    },
    [pdfDocument, handlePdfLoad, handleError]
  );

  return (
    <div
      className="min-h-screen bg-gray-900 text-white flex flex-col relative"
      onDragOver={handleAppDragOver}
      onDragLeave={handleAppDragLeave}
      onDrop={handleAppDrop}
    >
      {isDraggingFile && (
        <div className="fixed inset-0 bg-blue-900/60 backdrop-blur-xs border-4 border-dashed border-blue-400 z-50 flex items-center justify-center pointer-events-none">
          <div className="text-2xl font-semibold text-white bg-gray-900/90 px-6 py-3 rounded-xl shadow-xl">
            Drop PDF to open
          </div>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="fixed top-4 left-1/2 -translate-x-1/2 bg-red-600 text-white px-6 py-3 rounded-lg shadow-lg z-50 max-w-2xl"
        >
          <div className="flex items-center gap-3">
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="ml-auto hover:bg-red-700 rounded p-1 text-white cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {!pdfDocument ? (
        <div className="flex items-center justify-center min-h-screen">
          <PdfLoader onPdfLoad={handlePdfLoad} onError={handleError} />
        </div>
      ) : (
        <>
          <PdfViewer
            pdfDocument={pdfDocument}
            pagesPerView={effectivePagesPerView}
            currentPage={currentPage}
            zoomLevel={zoomLevel}
            rotation={rotation}
            scrollMode={scrollMode}
            lightingMode={lightingMode}
            coverOffset={coverOffset}
            rollingTurn={rollingTurn}
            smartCrop={smartCrop}
            edgeTapZones={edgeTapZones}
            onPageChange={setCurrentPage}
            onZoomChange={handleZoomChange}
            onToggleToolbar={() => setIsToolbarVisible((prev) => !prev)}
            jumpRequest={jumpRequest}
            searchQuery={isSearchOpen ? searchQuery : ''}
            activeSearchPage={
              isSearchOpen && searchMatches.length > 0
                ? searchMatches[currentMatchIndex] ?? null
                : null
            }
            viewportDimensions={viewportDimensions}
          />
          <SearchBar
            isOpen={isSearchOpen}
            query={searchQuery}
            isSearching={isSearching}
            currentMatchIndex={currentMatchIndex}
            totalMatches={searchMatches.length}
            onQueryChange={handleSearchQueryChange}
            onNext={handleSearchNext}
            onPrev={handleSearchPrev}
            onClose={handleCloseSearch}
          />
          <Toolbar
            zoomLevel={zoomLevel}
            fitMode={fitMode}
            scrollMode={scrollMode}
            currentPage={currentPage}
            totalPages={pdfDocument.numPages}
            isVisible={isToolbarVisible || isSearchOpen || isToolbarPinned}
            isFullscreen={isFullscreen}
            wakeLockEnabled={wakeLockEnabled}
            lightingMode={lightingMode}
            coverOffset={coverOffset}
            rollingTurn={rollingTurn}
            smartCrop={smartCrop}
            edgeTapZones={edgeTapZones}
            rotation={rotation}
            onInteractionChange={(active) => {
              setIsToolbarPinned(active);
              if (active) setIsToolbarVisible(true);
            }}
            onZoomChange={handleZoomChange}
            onFitToPage={() => void handleFitToPages(1)}
            onFitToTwoPages={() => void handleFitToPages(2)}
            onFitToThreePages={() => void handleFitToPages(3)}
            onFitToWidth={handleFitToWidth}
            onJumpToPage={handleJumpToPage}
            onScrollModeChange={setScrollMode}
            onToggleFullscreen={handleToggleFullscreen}
            onToggleWakeLock={() => setWakeLockEnabled((prev) => !prev)}
            onCycleLightingMode={handleCycleLightingMode}
            onToggleCoverOffset={() => setCoverOffset((prev) => !prev)}
            onToggleRollingTurn={() => setRollingTurn((prev) => !prev)}
            onToggleSmartCrop={() => setSmartCrop((prev) => !prev)}
            onToggleEdgeTapZones={() => setEdgeTapZones((prev) => !prev)}
            onRotate={handleRotate}
            onToggleSearch={() => setIsSearchOpen((prev) => !prev)}
            onDownload={handleDownload}
            onClose={handleClosePdf}
          />
        </>
      )}
    </div>
  );
}

export default App;

