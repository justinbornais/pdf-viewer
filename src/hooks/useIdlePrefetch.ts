import { useEffect } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

type IdleHandle = number;

function scheduleIdle(callback: () => void): IdleHandle {
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    return window.requestIdleCallback(callback, { timeout: 1000 });
  }
  return globalThis.setTimeout(callback, 200) as unknown as number;
}

function cancelIdle(handle: IdleHandle): void {
  if (typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
    window.cancelIdleCallback(handle);
    return;
  }
  globalThis.clearTimeout(handle);
}

/**
 * Gently warms adjacent page objects and unscaled dimensions during browser idle
 * periods, and pauses completely when the tab is hidden to avoid background CPU use.
 */
export function useIdlePrefetch(
  pdfDocument: PDFDocumentProxy,
  currentPage: number,
  ensurePageSize: (pageNumber: number) => Promise<void>,
  lookAhead: number = 4
) {
  useEffect(() => {
    let cancelled = false;
    let idleHandle: IdleHandle | null = null;
    const queue: number[] = [];

    for (let offset = 1; offset <= lookAhead; offset++) {
      const next = currentPage + offset;
      const prev = currentPage - offset;
      if (next <= pdfDocument.numPages) queue.push(next);
      if (prev >= 1) queue.push(prev);
    }

    const cancelScheduled = () => {
      if (idleHandle !== null) {
        cancelIdle(idleHandle);
        idleHandle = null;
      }
    };

    const runNext = () => {
      idleHandle = null;
      if (cancelled || document.hidden || queue.length === 0) return;

      const pageNumber = queue.shift()!;
      void ensurePageSize(pageNumber).finally(() => {
        if (!cancelled && !document.hidden && queue.length > 0) {
          idleHandle = scheduleIdle(runNext);
        }
      });
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelScheduled();
      } else if (queue.length > 0 && idleHandle === null) {
        idleHandle = scheduleIdle(runNext);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!document.hidden && queue.length > 0) {
      idleHandle = scheduleIdle(runNext);
    }

    return () => {
      cancelled = true;
      cancelScheduled();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pdfDocument, currentPage, ensurePageSize, lookAhead]);
}
