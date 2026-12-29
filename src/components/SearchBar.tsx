import { useEffect, useRef, type KeyboardEvent } from 'react';

interface SearchBarProps {
  isOpen: boolean;
  query: string;
  isSearching: boolean;
  currentMatchIndex: number;
  totalMatches: number;
  onQueryChange: (query: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

export function SearchBar({
  isOpen,
  query,
  isSearching,
  currentMatchIndex,
  totalMatches,
  onQueryChange,
  onNext,
  onPrev,
  onClose,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        onPrev();
      } else {
        onNext();
      }
    }
  };

  return (
    <div
      role="search"
      aria-label="Search document"
      className="fixed top-4 right-6 bg-gray-800/95 backdrop-blur-sm rounded-lg shadow-2xl p-2 flex items-center gap-1.5 z-50 border border-gray-700/60"
    >
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Find in PDF..."
        aria-label="Search query"
        className="w-52 px-2.5 py-1.5 text-sm bg-gray-900 border border-gray-700 rounded text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />

      <span className="text-xs text-gray-400 tabular-nums min-w-[4rem] text-center px-1">
        {isSearching
          ? '...'
          : query.trim()
            ? totalMatches > 0
              ? `${currentMatchIndex + 1} / ${totalMatches}`
              : '0 / 0'
            : ''}
      </span>

      <button
        onClick={onPrev}
        disabled={totalMatches === 0}
        aria-label="Previous match"
        title="Previous Match (Shift+Enter)"
        className="p-1.5 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed rounded text-white cursor-pointer"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
        </svg>
      </button>

      <button
        onClick={onNext}
        disabled={totalMatches === 0}
        aria-label="Next match"
        title="Next Match (Enter)"
        className="p-1.5 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed rounded text-white cursor-pointer"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      <button
        onClick={onClose}
        aria-label="Close search"
        title="Close (Escape)"
        className="p-1.5 hover:bg-gray-700 rounded text-gray-300 hover:text-white cursor-pointer"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}
