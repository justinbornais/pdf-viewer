import { useEffect, useRef } from 'react';

export function useResizeObserver(
  callback: (width: number, height: number) => void
) {
  const observerRef = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    let rafId: number | null = null;
    let latestWidth = 0;
    let latestHeight = 0;

    observerRef.current = new ResizeObserver((entries) => {
      if (!entries[0]) return;
      const { width, height } = entries[0].contentRect;
      latestWidth = width;
      latestHeight = height;

      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        callback(latestWidth, latestHeight);
      });
    });

    observerRef.current.observe(document.documentElement);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, [callback]);
}
