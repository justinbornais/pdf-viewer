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
  rotation: number;
  defaultSize: BasePageSize;
  map: Map<number, BasePageSize>;
  cropMap: Map<number, CropBox>;
}

/**
 * Tracks unscaled (scale=1) page dimensions and optional smart-crop margin insets
 * per page number and rotation so mixed-size, mixed-orientation, and rotated PDFs
 * render accurately.
 */
export function usePageDimensions(pdfDocument: PDFDocumentProxy, rotation: number = 0) {
  const [store, setStore] = useState<DimensionStore>(() => ({
    doc: pdfDocument,
    rotation,
    defaultSize: DEFAULT_PAGE_SIZE,
    map: new Map(),
    cropMap: new Map(),
  }));

  const isCurrent = store.doc === pdfDocument && store.rotation === rotation;
  const currentDefaultSize = isCurrent ? store.defaultSize : DEFAULT_PAGE_SIZE;
  const currentMap = isCurrent ? store.map : null;
  const currentCropMap = isCurrent ? store.cropMap : null;

  // Seed default size from page 1 whenever the document or rotation changes
  useEffect(() => {
    let cancelled = false;

    const seedFirstPage = async () => {
      try {
        const page = await pdfDocument.getPage(1);
        if (cancelled) return;
        const viewport = page.getViewport({
          scale: 1,
          rotation: (page.rotate + rotation) % 360,
        });
        const size = { width: viewport.width, height: viewport.height };
        setStore((prev) => {
          const matches = prev.doc === pdfDocument && prev.rotation === rotation;
          const baseMap = matches ? new Map(prev.map) : new Map<number, BasePageSize>();
          const baseCropMap = matches ? new Map(prev.cropMap) : new Map<number, CropBox>();
          baseMap.set(1, size);
          return { doc: pdfDocument, rotation, defaultSize: size, map: baseMap, cropMap: baseCropMap };
        });
      } catch {
        // Keep default fallback size if page 1 fails to report dimensions
      }
    };

    void seedFirstPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDocument, rotation]);

  const registerPageSize = useCallback(
    (pageNumber: number, width: number, height: number) => {
      setStore((prev) => {
        const matches = prev.doc === pdfDocument && prev.rotation === rotation;
        const baseDefault = matches ? prev.defaultSize : DEFAULT_PAGE_SIZE;
        const baseMap = matches ? prev.map : new Map<number, BasePageSize>();
        const baseCropMap = matches ? prev.cropMap : new Map<number, CropBox>();
        const existing = baseMap.get(pageNumber);
        if (existing && existing.width === width && existing.height === height && matches) {
          return prev;
        }
        const nextMap = new Map(baseMap);
        nextMap.set(pageNumber, { width, height });
        return { doc: pdfDocument, rotation, defaultSize: baseDefault, map: nextMap, cropMap: baseCropMap };
      });
    },
    [pdfDocument, rotation]
  );

  const registerCropBox = useCallback(
    (pageNumber: number, crop: CropBox) => {
      setStore((prev) => {
        const matches = prev.doc === pdfDocument && prev.rotation === rotation;
        const baseDefault = matches ? prev.defaultSize : DEFAULT_PAGE_SIZE;
        const baseMap = matches ? prev.map : new Map<number, BasePageSize>();
        const baseCropMap = matches ? prev.cropMap : new Map<number, CropBox>();
        const existing = baseCropMap.get(pageNumber);
        if (
          existing &&
          matches &&
          existing.left === crop.left &&
          existing.top === crop.top &&
          existing.right === crop.right &&
          existing.bottom === crop.bottom
        ) {
          return prev;
        }
        const nextCropMap = new Map(baseCropMap);
        nextCropMap.set(pageNumber, crop);
        return { doc: pdfDocument, rotation, defaultSize: baseDefault, map: baseMap, cropMap: nextCropMap };
      });
    },
    [pdfDocument, rotation]
  );

  const ensurePageSize = useCallback(
    async (pageNumber: number) => {
      if (pageNumber < 1 || pageNumber > pdfDocument.numPages) return;
      try {
        const page = await pdfDocument.getPage(pageNumber);
        const viewport = page.getViewport({
          scale: 1,
          rotation: (page.rotate + rotation) % 360,
        });
        registerPageSize(pageNumber, viewport.width, viewport.height);
      } catch {
        // Ignore transient lookup errors
      }
    },
    [pdfDocument, rotation, registerPageSize]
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
