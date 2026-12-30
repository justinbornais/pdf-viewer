import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface AppState {
  pdfDocument: PDFDocumentProxy | null;
  currentPage: number;
  totalPages: number;
  zoomLevel: number;
  scrollMode: 'horizontal' | 'vertical';
  viewportDimensions: { width: number; height: number };
  pagesPerView: number;
  loading: boolean;
  error: string | null;
}

export interface PageDimensions {
  width: number;
  height: number;
  aspectRatio: number;
}

export type LightingMode = 'paper' | 'off-white' | 'warm' | 'dark';
export type FitMode = 'width' | 'page' | 'two-pages' | 'three-pages' | 'custom';

export interface VisiblePageRange {
  start: number;
  end: number;
}
