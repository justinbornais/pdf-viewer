interface ToolbarProps {
  zoomLevel: number;
  scrollMode: 'horizontal' | 'vertical';
  currentPage: number;
  totalPages: number;
  onZoomChange: (zoom: number) => void;
  onScrollModeChange: (mode: 'horizontal' | 'vertical') => void;
  onDownload: () => void;
}

export function Toolbar({
  zoomLevel,
  scrollMode,
  currentPage,
  totalPages,
  onZoomChange,
  onScrollModeChange,
  onDownload,
}: ToolbarProps) {
  const handleZoomIn = () => onZoomChange(Math.min(3, zoomLevel + 0.2));
  const handleZoomOut = () => onZoomChange(Math.max(0.5, zoomLevel - 0.2));
  const toggleScrollMode = () =>
    onScrollModeChange(scrollMode === 'horizontal' ? 'vertical' : 'horizontal');

  return (
    <div className="fixed bottom-6 right-6 bg-gray-800/95 backdrop-blur-sm rounded-lg shadow-2xl p-2 flex items-center gap-1 z-50 border border-gray-700/60">
      <button
        onClick={handleZoomOut}
        aria-label="Zoom out"
        className="p-2.5 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title="Zoom Out"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7" />
        </svg>
      </button>

      <div className="flex items-center px-2 text-sm font-medium text-white tabular-nums">
        {Math.round(zoomLevel * 100)}%
      </div>

      <div className="flex items-center px-2 text-sm font-medium text-gray-400 tabular-nums">
        {currentPage} / {totalPages}
      </div>

      <button
        onClick={handleZoomIn}
        aria-label="Zoom in"
        className="p-2.5 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title="Zoom In"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
        </svg>
      </button>

      <div className="w-px h-6 bg-gray-700 mx-1" />

      <button
        onClick={toggleScrollMode}
        aria-label="Toggle scroll mode"
        className="p-2.5 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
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
        onClick={onDownload}
        aria-label="Download PDF"
        className="p-2.5 hover:bg-gray-700 rounded-lg text-white cursor-pointer"
        title="Download PDF"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
      </button>
    </div>
  );
}
