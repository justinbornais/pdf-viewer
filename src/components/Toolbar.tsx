import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { FitMode, LightingMode } from '../types';

const LIGHTING_LABELS: Record<LightingMode, string> = {
  paper: 'Paper',
  'off-white': 'Off-White',
  warm: 'Warm',
  dark: 'Dark',
};

const LIGHTING_SWATCH: Record<LightingMode, string> = {
  paper: 'bg-white border-gray-400',
  'off-white': 'bg-[#f6f3ea] border-amber-200',
  warm: 'bg-[#e6d2ad] border-amber-500',
  dark: 'bg-gray-900 border-gray-500',
};

interface ToolbarProps {
  zoomLevel: number;
  fitMode: FitMode;
  scrollMode: 'horizontal' | 'vertical';
  currentPage: number;
  totalPages: number;
  isVisible: boolean;
  isFullscreen: boolean;
  wakeLockEnabled: boolean;
  lightingMode: LightingMode;
  coverOffset: boolean;
  rollingTurn: boolean;
  smartCrop: boolean;
  edgeTapZones: boolean;
  rotation: number;
  onInteractionChange?: (active: boolean) => void;
  onZoomChange: (zoom: number) => void;
  onFitToPage: () => void;
  onFitToTwoPages: () => void;
  onFitToThreePages: () => void;
  onFitToWidth: () => void;
  onJumpToPage: (page: number) => void;
  onScrollModeChange: (mode: 'horizontal' | 'vertical') => void;
  onToggleFullscreen: () => void;
  onToggleWakeLock: () => void;
  onCycleLightingMode: () => void;
  onToggleCoverOffset: () => void;
  onToggleRollingTurn: () => void;
  onToggleSmartCrop: () => void;
  onToggleEdgeTapZones: () => void;
  onRotate: () => void;
  onToggleSearch: () => void;
  onDownload: () => void;
  onClose: () => void;
}

export function Toolbar({
  zoomLevel,
  fitMode,
  scrollMode,
  currentPage,
  totalPages,
  isVisible,
  isFullscreen,
  wakeLockEnabled,
  lightingMode,
  coverOffset,
  rollingTurn,
  smartCrop,
  edgeTapZones,
  rotation,
  onInteractionChange,
  onZoomChange,
  onFitToPage,
  onFitToTwoPages,
  onFitToThreePages,
  onFitToWidth,
  onJumpToPage,
  onScrollModeChange,
  onToggleFullscreen,
  onToggleWakeLock,
  onCycleLightingMode,
  onToggleCoverOffset,
  onToggleRollingTurn,
  onToggleSmartCrop,
  onToggleEdgeTapZones,
  onRotate,
  onToggleSearch,
  onDownload,
  onClose,
}: ToolbarProps) {
  const [pageInput, setPageInput] = useState<string | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!optionsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        optionsContainerRef.current &&
        !optionsContainerRef.current.contains(event.target as Node)
      ) {
        setOptionsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOptionsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [optionsOpen]);
  const handleZoomIn = () => onZoomChange(Math.min(3, zoomLevel + 0.2));
  const handleZoomOut = () => onZoomChange(Math.max(0.1, zoomLevel - 0.2));
  const toggleScrollMode = () =>
    onScrollModeChange(scrollMode === 'horizontal' ? 'vertical' : 'horizontal');

  const commitPageInput = () => {
    if (pageInput === null) return;
    const parsed = parseInt(pageInput, 10);
    setPageInput(null);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(1, Math.min(totalPages, parsed));
      onJumpToPage(clamped);
    }
  };

  const handlePageSubmit = (e: FormEvent) => {
    e.preventDefault();
    commitPageInput();
  };

  return (
    <div
      data-toolbar
      data-visible={isVisible ? 'true' : 'false'}
      onPointerEnter={() => onInteractionChange?.(true)}
      onPointerLeave={() => onInteractionChange?.(false)}
      onFocusCapture={() => onInteractionChange?.(true)}
      onBlurCapture={() => onInteractionChange?.(false)}
      className={`fixed bottom-6 right-6 bg-gray-800/95 backdrop-blur-sm rounded-lg shadow-2xl p-2 flex items-center gap-1 z-50 border border-gray-700/60 transition-all duration-300 ${
        isVisible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <button
        onClick={handleZoomOut}
        aria-label="Zoom out"
        className="p-2 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title="Zoom Out"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7" />
        </svg>
      </button>

      <div className="flex items-center px-1.5 text-sm font-medium text-white tabular-nums min-w-[3.25rem] justify-center">
        {Math.round(zoomLevel * 100)}%
      </div>

      <button
        onClick={handleZoomIn}
        aria-label="Zoom in"
        className="p-2 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title="Zoom In"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
        </svg>
      </button>

      <button
        onClick={onFitToWidth}
        aria-label="Fit to width"
        aria-pressed={fitMode === 'width'}
        className={`px-2 py-1.5 text-xs font-medium hover:bg-gray-700 rounded-lg cursor-pointer ${
          fitMode === 'width' ? 'bg-blue-500/20 text-blue-300' : 'text-gray-200'
        }`}
        title="Fit to Width"
      >
        Width
      </button>

      <button
        onClick={onFitToPage}
        aria-label="Fit to page"
        aria-pressed={fitMode === 'page'}
        className={`px-2 py-1.5 text-xs font-medium hover:bg-gray-700 rounded-lg cursor-pointer ${
          fitMode === 'page' ? 'bg-blue-500/20 text-blue-300' : 'text-gray-200'
        }`}
        title="Fit to 1 Page (100% of whole page)"
      >
        1P
      </button>

      <button
        onClick={onFitToTwoPages}
        aria-label="Fit to two pages"
        aria-pressed={fitMode === 'two-pages'}
        className={`px-2 py-1.5 text-xs font-medium hover:bg-gray-700 rounded-lg cursor-pointer ${
          fitMode === 'two-pages' ? 'bg-blue-500/20 text-blue-300' : 'text-gray-200'
        }`}
        title="Fit to 2 Pages side-by-side"
      >
        2P
      </button>

      <button
        onClick={onFitToThreePages}
        aria-label="Fit to three pages"
        aria-pressed={fitMode === 'three-pages'}
        className={`px-2 py-1.5 text-xs font-medium hover:bg-gray-700 rounded-lg cursor-pointer ${
          fitMode === 'three-pages' ? 'bg-blue-500/20 text-blue-300' : 'text-gray-200'
        }`}
        title="Fit to 3 Pages side-by-side"
      >
        3P
      </button>

      <div className="w-px h-6 bg-gray-700 mx-1" />

      <form onSubmit={handlePageSubmit} className="flex items-center gap-1 px-1">
        <input
          type="text"
          inputMode="numeric"
          aria-label="Jump to page"
          value={pageInput ?? String(currentPage)}
          onFocus={(e) => {
            setPageInput(String(currentPage));
            e.currentTarget.select();
          }}
          onChange={(e) => setPageInput(e.target.value)}
          onBlur={commitPageInput}
          className="w-11 px-1.5 py-1 text-center text-sm font-medium bg-gray-900 border border-gray-700 rounded text-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
        />
        <span className="text-sm font-medium text-gray-400 tabular-nums">/ {totalPages}</span>
      </form>

      <div className="w-px h-6 bg-gray-700 mx-1" />

      <button
        onClick={toggleScrollMode}
        aria-label="Toggle scroll mode"
        className="p-2 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title={`Switch to ${scrollMode === 'horizontal' ? 'Vertical' : 'Horizontal'} Scroll`}
      >
        {scrollMode === 'horizontal' ? (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12M8 12h12m-12 5h12M3 7h.01M3 12h.01M3 17h.01" />
          </svg>
        )}
      </button>

      <button
        onClick={onCycleLightingMode}
        aria-label="Cycle lighting mode"
        title={`Lighting: ${LIGHTING_LABELS[lightingMode]} (click to cycle)`}
        className="flex items-center gap-1.5 px-2 py-1.5 hover:bg-gray-700 rounded-lg text-xs font-medium text-gray-200 cursor-pointer"
      >
        <span className={`w-3.5 h-3.5 rounded-full border ${LIGHTING_SWATCH[lightingMode]}`} />
        <span className="hidden sm:inline">{LIGHTING_LABELS[lightingMode]}</span>
      </button>

      <button
        onClick={onToggleWakeLock}
        aria-label="Keep screen awake"
        aria-pressed={wakeLockEnabled}
        className={`p-2 hover:bg-gray-700 rounded-lg cursor-pointer ${
          wakeLockEnabled ? 'text-amber-300 bg-amber-500/15' : 'text-gray-300'
        }`}
        title={wakeLockEnabled ? 'Screen Wake Lock: ON (click to allow sleep)' : 'Keep Screen Awake (off)'}
      >
        {wakeLockEnabled ? (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
          </svg>
        )}
      </button>

      <div ref={optionsContainerRef} className="relative">
        <button
          onClick={() => setOptionsOpen((prev) => !prev)}
          aria-label="Sheet music view options"
          aria-expanded={optionsOpen}
          title="View Options"
          className={`p-2 hover:bg-gray-700 rounded-lg cursor-pointer ${
            optionsOpen || coverOffset || rollingTurn || smartCrop || edgeTapZones || rotation !== 0
              ? 'text-blue-400'
              : 'text-gray-300'
          }`}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
          </svg>
        </button>

        {optionsOpen && (
          <div className="absolute bottom-full right-0 mb-2 w-56 bg-gray-800/95 backdrop-blur-sm border border-gray-700/70 rounded-lg shadow-2xl p-2 space-y-1">
            <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-gray-700/60 text-xs text-gray-200 cursor-pointer">
              <span>Cover Page Offset</span>
              <input
                type="checkbox"
                checked={coverOffset}
                onChange={onToggleCoverOffset}
                aria-label="Toggle cover page offset"
                className="accent-blue-500 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-gray-700/60 text-xs text-gray-200 cursor-pointer">
              <span>Rolling Page Turn</span>
              <input
                type="checkbox"
                checked={rollingTurn}
                onChange={onToggleRollingTurn}
                aria-label="Toggle rolling page turn"
                className="accent-blue-500 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-gray-700/60 text-xs text-gray-200 cursor-pointer">
              <span>Auto-Trim Margins</span>
              <input
                type="checkbox"
                checked={smartCrop}
                onChange={onToggleSmartCrop}
                aria-label="Toggle auto-trim margins"
                className="accent-blue-500 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-gray-700/60 text-xs text-gray-200 cursor-pointer">
              <span>Edge Tap Page Turns</span>
              <input
                type="checkbox"
                checked={edgeTapZones}
                onChange={onToggleEdgeTapZones}
                aria-label="Toggle edge tap zones"
                className="accent-blue-500 cursor-pointer"
              />
            </label>
            <div className="h-px bg-gray-700/70 my-1" />
            <button
              type="button"
              onClick={onRotate}
              aria-label="Rotate pages 90 degrees"
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-gray-700/60 text-xs text-gray-200 cursor-pointer"
            >
              <span>Rotate 90° (R)</span>
              <span className="text-gray-400 tabular-nums">{rotation}°</span>
            </button>
          </div>
        )}
      </div>

      <button
        onClick={onToggleFullscreen}
        aria-label="Toggle fullscreen"
        aria-pressed={isFullscreen}
        className={`p-2 hover:bg-gray-700 rounded-lg cursor-pointer ${
          isFullscreen ? 'text-blue-400' : 'text-white'
        }`}
        title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
      >
        {isFullscreen ? (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9V4m0 5H4m11 0V4m0 5h5M9 15v5m0-5H4m11 0v5m0-5h5" />
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5" />
          </svg>
        )}
      </button>

      <button
        onClick={onToggleSearch}
        aria-label="Search PDF"
        className="p-2 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title="Search (Ctrl+F)"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
        </svg>
      </button>

      <button
        onClick={onDownload}
        aria-label="Download PDF"
        className="p-2 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title="Download PDF"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
      </button>

      <button
        onClick={onClose}
        aria-label="Close PDF"
        className="p-2 hover:bg-gray-700 rounded-lg text-gray-300 hover:text-white cursor-pointer"
        title="Close / Open another PDF"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}
