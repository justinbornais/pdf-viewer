import { useState, useEffect, useCallback, useRef, type DragEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import './config/pdfjs'; // Initialize PDF.js
import { PdfLoader } from './components/PdfLoader';
import { PdfViewer, type JumpRequest } from './components/PdfViewer';
import { Toolbar } from './components/Toolbar';
import { calculatePagesPerView } from './utils/layout';
import { loadPdfFromUrl, loadPdfFromFile } from './utils/pdfLoader';
import { downloadPdf, getFilenameFromUrl } from './utils/download';
import { getErrorMessage, getErrorName } from './utils/errors';
import { useResizeObserver } from './hooks/useResizeObserver';

function App() {
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
  const [pdfFilename, setPdfFilename] = useState('document.pdf');
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [scrollMode, setScrollMode] = useState<'horizontal' | 'vertical'>('horizontal');
  const [viewportDimensions, setViewportDimensions] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const [pagesPerView, setPagesPerView] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [pageAspectRatio, setPageAspectRatio] = useState(0.707); // Default A4 ratio
  const [jumpRequest, setJumpRequest] = useState<JumpRequest | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const pdfDocumentRef = useRef<PDFDocumentProxy | null>(null);
  const jumpIdRef = useRef(0);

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

    setPdfDocument(pdf);
    setPdfFilename(filename);
    setCurrentPage(1);
    setError(null);

    // Get first page to calculate aspect ratio and initial zoom
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const aspectRatio = viewport.width / viewport.height;
    setPageAspectRatio(aspectRatio);

    // Calculate initial zoom to fit maximum viewport height
    const maxHeight = window.innerHeight - 20;
    const initialZoom = maxHeight / viewport.height;
    setZoomLevel(initialZoom);

    // Calculate initial pages per view
    const pages = calculatePagesPerView(
      viewportDimensions.width,
      viewportDimensions.height,
      aspectRatio
    );
    setPagesPerView(pages);

    // Reset scroll position to top-left
    setTimeout(() => {
      const scrollContainer = document.querySelector('[data-pdf-viewer-container]');
      if (scrollContainer) {
        scrollContainer.scrollLeft = 0;
        scrollContainer.scrollTop = 0;
      }
    }, 0);
  }, [viewportDimensions]);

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
    setError(null);
  }, []);

  // Jump to a specific page
  const handleJumpToPage = useCallback((page: number) => {
    jumpIdRef.current += 1;
    setJumpRequest({ page, id: jumpIdRef.current });
  }, []);

  // Fit current page to viewport width
  const handleFitToWidth = useCallback(async () => {
    if (!pdfDocument) return;
    try {
      const page = await pdfDocument.getPage(currentPage);
      const viewport = page.getViewport({ scale: 1 });
      const availableWidth = Math.max(200, viewportDimensions.width - 32);
      const nextZoom = Math.max(0.5, Math.min(3, availableWidth / viewport.width));
      setZoomLevel(nextZoom);
    } catch {
      // Ignore transient page lookup errors
    }
  }, [pdfDocument, currentPage, viewportDimensions.width]);

  // Fit current page within the viewport
  const handleFitToPage = useCallback(async () => {
    if (!pdfDocument) return;
    try {
      const page = await pdfDocument.getPage(currentPage);
      const viewport = page.getViewport({ scale: 1 });
      const availableWidth = Math.max(200, viewportDimensions.width - 32);
      const availableHeight = Math.max(200, viewportDimensions.height - 32);
      const nextZoom = Math.max(
        0.5,
        Math.min(3, availableWidth / viewport.width, availableHeight / viewport.height)
      );
      setZoomLevel(nextZoom);
    } catch {
      // Ignore transient page lookup errors
    }
  }, [pdfDocument, currentPage, viewportDimensions.width, viewportDimensions.height]);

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
            pagesPerView={pagesPerView}
            currentPage={currentPage}
            zoomLevel={zoomLevel}
            scrollMode={scrollMode}
            onPageChange={setCurrentPage}
            onZoomChange={setZoomLevel}
            jumpRequest={jumpRequest}
            viewportDimensions={viewportDimensions}
          />
          <Toolbar
            zoomLevel={zoomLevel}
            scrollMode={scrollMode}
            currentPage={currentPage}
            totalPages={pdfDocument.numPages}
            onZoomChange={setZoomLevel}
            onFitToPage={handleFitToPage}
            onFitToWidth={handleFitToWidth}
            onJumpToPage={handleJumpToPage}
            onScrollModeChange={setScrollMode}
            onDownload={handleDownload}
            onClose={handleClosePdf}
          />
        </>
      )}
    </div>
  );
}

export default App;

