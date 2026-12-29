import { useCallback, useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface BasePageSize {
  width: number;
  height: number;
}

const DEFAULT_PAGE_SIZE: BasePageSize = { width: 612, height: 792 };

interface DimensionStore {
  doc: PDFDocumentProxy;
  defaultSize: BasePageSize;
  map: Map<number, BasePageSize>;
}

/**
 * Tracks unscaled (scale=1) page dimensions per page number so mixed-size
 * and mixed-orientation PDFs render at their true aspect ratio without clipping.
 */
export function usePageDimensions(pdfDocument: PDFDocumentProxy) {
  const [store, setStore] = useState<DimensionStore>(() => ({
    doc: pdfDocument,
    defaultSize: DEFAULT_PAGE_SIZE,
    map: new Map(),
  }));

  const currentDefaultSize = store.doc === pdfDocument ? store.defaultSize : DEFAULT_PAGE_SIZE;
  const currentMap = store.doc === pdfDocument ? store.map : null;

  // Seed default size from page 1 whenever the document changes
  useEffect(() => {
    let cancelled = false;

    const seedFirstPage = async () => {
      try {
        const page = await pdfDocument.getPage(1);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 1 });
        const size = { width: viewport.width, height: viewport.height };
        setStore((prev) => {
          const baseMap = prev.doc === pdfDocument ? new Map(prev.map) : new Map<number, BasePageSize>();
          baseMap.set(1, size);
          return { doc: pdfDocument, defaultSize: size, map: baseMap };
        });
      } catch {
        // Keep default fallback size if page 1 fails to report dimensions
      }
    };

    void seedFirstPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDocument]);

  const registerPageSize = useCallback(
    (pageNumber: number, width: number, height: number) => {
      setStore((prev) => {
        const baseDefault = prev.doc === pdfDocument ? prev.defaultSize : DEFAULT_PAGE_SIZE;
        const baseMap = prev.doc === pdfDocument ? prev.map : new Map<number, BasePageSize>();
        const existing = baseMap.get(pageNumber);
        if (existing && existing.width === width && existing.height === height && prev.doc === pdfDocument) {
          return prev;
        }
        const nextMap = new Map(baseMap);
        nextMap.set(pageNumber, { width, height });
        return { doc: pdfDocument, defaultSize: baseDefault, map: nextMap };
      });
    },
    [pdfDocument]
  );

  const ensurePageSize = useCallback(
    async (pageNumber: number) => {
      if (pageNumber < 1 || pageNumber > pdfDocument.numPages) return;
      try {
        const page = await pdfDocument.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        registerPageSize(pageNumber, viewport.width, viewport.height);
      } catch {
        // Ignore transient lookup errors
      }
    },
    [pdfDocument, registerPageSize]
  );

  const getPageSize = useCallback(
    (pageNumber: number): BasePageSize => {
      return currentMap?.get(pageNumber) ?? currentDefaultSize;
    },
    [currentMap, currentDefaultSize]
  );

  return { defaultSize: currentDefaultSize, getPageSize, registerPageSize, ensurePageSize };
}
