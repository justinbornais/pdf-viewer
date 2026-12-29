import { useCallback, useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { CropBox } from '../utils/smartCrop';

export interface BasePageSize {
  width: number;
  height: number;
}

const DEFAULT_PAGE_SIZE: BasePageSize = { width: 612, height: 792 };

interface DimensionStore {
  doc: PDFDocumentProxy;
  defaultSize: BasePageSize;
  map: Map<number, BasePageSize>;
  cropMap: Map<number, CropBox>;
}

/**
 * Tracks unscaled (scale=1) page dimensions and optional smart-crop margin insets
 * per page number so mixed-size and mixed-orientation PDFs render accurately.
 */
export function usePageDimensions(pdfDocument: PDFDocumentProxy) {
  const [store, setStore] = useState<DimensionStore>(() => ({
    doc: pdfDocument,
    defaultSize: DEFAULT_PAGE_SIZE,
    map: new Map(),
    cropMap: new Map(),
  }));

  const currentDefaultSize = store.doc === pdfDocument ? store.defaultSize : DEFAULT_PAGE_SIZE;
  const currentMap = store.doc === pdfDocument ? store.map : null;
  const currentCropMap = store.doc === pdfDocument ? store.cropMap : null;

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
          const baseCropMap = prev.doc === pdfDocument ? new Map(prev.cropMap) : new Map<number, CropBox>();
          baseMap.set(1, size);
          return { doc: pdfDocument, defaultSize: size, map: baseMap, cropMap: baseCropMap };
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
        const baseCropMap = prev.doc === pdfDocument ? prev.cropMap : new Map<number, CropBox>();
        const existing = baseMap.get(pageNumber);
        if (existing && existing.width === width && existing.height === height && prev.doc === pdfDocument) {
          return prev;
        }
        const nextMap = new Map(baseMap);
        nextMap.set(pageNumber, { width, height });
        return { doc: pdfDocument, defaultSize: baseDefault, map: nextMap, cropMap: baseCropMap };
      });
    },
    [pdfDocument]
  );

  const registerCropBox = useCallback(
    (pageNumber: number, crop: CropBox) => {
      setStore((prev) => {
        const baseDefault = prev.doc === pdfDocument ? prev.defaultSize : DEFAULT_PAGE_SIZE;
        const baseMap = prev.doc === pdfDocument ? prev.map : new Map<number, BasePageSize>();
        const baseCropMap = prev.doc === pdfDocument ? prev.cropMap : new Map<number, CropBox>();
        const existing = baseCropMap.get(pageNumber);
        if (
          existing &&
          prev.doc === pdfDocument &&
          existing.left === crop.left &&
          existing.top === crop.top &&
          existing.right === crop.right &&
          existing.bottom === crop.bottom
        ) {
          return prev;
        }
        const nextCropMap = new Map(baseCropMap);
        nextCropMap.set(pageNumber, crop);
        return { doc: pdfDocument, defaultSize: baseDefault, map: baseMap, cropMap: nextCropMap };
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

  const getCropBox = useCallback(
    (pageNumber: number): CropBox | undefined => {
      return currentCropMap?.get(pageNumber);
    },
    [currentCropMap]
  );

  return {
    defaultSize: currentDefaultSize,
    getPageSize,
    registerPageSize,
    ensurePageSize,
    getCropBox,
    registerCropBox,
  };
}
