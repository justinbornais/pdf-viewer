import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { loadPdfFromUrl, loadPdfFromFile } from '../utils/pdfLoader';
import { getErrorMessage, getErrorName } from '../utils/errors';
import { getFilenameFromUrl } from '../utils/download';

interface PdfLoaderProps {
  onPdfLoad: (pdf: PDFDocumentProxy, filename?: string) => void;
  onError: (error: string) => void;
}

export function PdfLoader({ onPdfLoad, onError }: PdfLoaderProps) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const beginLoad = () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    return controller;
  };

  const loadFile = async (file: File) => {
    const controller = beginLoad();
    setLoading(true);
    try {
      const pdf = await loadPdfFromFile(file, controller.signal);
      if (controller.signal.aborted) {
        void pdf.destroy();
        return;
      }
      onPdfLoad(pdf, file.name);
    } catch (error: unknown) {
      if (controller.signal.aborted || getErrorName(error) === 'AbortError') {
        return;
      }
      onError(getErrorMessage(error));
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  };

  const handleUrlSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    const controller = beginLoad();
    setLoading(true);
    try {
      const pdf = await loadPdfFromUrl(url, controller.signal);
      if (controller.signal.aborted) {
        void pdf.destroy();
        return;
      }
      onPdfLoad(pdf, getFilenameFromUrl(url));
    } catch (error: unknown) {
      if (controller.signal.aborted || getErrorName(error) === 'AbortError') {
        return;
      }
      onError(getErrorMessage(error));
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file still fires onChange
    e.target.value = '';
    if (!file) return;
    await loadFile(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await loadFile(file);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`w-full max-w-2xl mx-auto p-6 space-y-6 rounded-xl border-2 border-dashed transition-colors ${
        isDragging ? 'border-blue-500 bg-blue-500/10' : 'border-gray-700/60 bg-gray-900/40'
      }`}
    >
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-2">PDF Viewer</h1>
        <p className="text-gray-400">Load a PDF from a URL, choose a file, or drag and drop one here</p>
      </div>

      {/* URL Input */}
      <form onSubmit={handleUrlSubmit} className="space-y-3">
        <div>
          <label htmlFor="pdf-url" className="block text-sm font-medium mb-2">
            Load from URL
          </label>
          <div className="flex gap-2">
            <input
              id="pdf-url"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Enter PDF URL (e.g., https://example.com/document.pdf)"
              className="flex-1 px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-lg font-medium text-white cursor-pointer"
            >
              {loading ? 'Loading...' : 'Load'}
            </button>
          </div>
        </div>
      </form>

      {/* File Upload */}
      <div>
        <label htmlFor="pdf-file" className="block text-sm font-medium mb-2">
          Upload from Computer
        </label>
        <input
          id="pdf-file"
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleFileUpload}
          disabled={loading}
          className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white hover:file:bg-blue-700 file:cursor-pointer disabled:opacity-50 cursor-pointer"
        />
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-gray-700 border-t-blue-500" />
        </div>
      )}
    </div>
  );
}
