# PDF Viewer

A fast, minimal, low-resource frontend-only PDF and sheet music viewer built with React 19, TypeScript, Vite, Tailwind CSS v4, and PDF.js v5.

## Features

- **Multiple Loading Methods**:
  - Load from URL (`?pdf=https://example.com/score.pdf` or URL input)
  - Upload local files or drag-and-drop anywhere on the page
  - Works 100% offline with a bundled local PDF.js worker and installable PWA support
- **Sleek, Minimal Reading Controls**:
  - Auto-hiding floating toolbar (fades after 2.5s of inactivity; center tap toggles on touchscreens)
  - Fit presets: **Width**, **1P** (100% single page), **2P** (2 pages side-by-side), and **3P** (3 pages side-by-side)
  - Horizontal and centered vertical scroll modes (vertical mouse wheel scrolls horizontally in horizontal mode)
  - Two-stage smooth CSS zoom + cursor-anchored `Ctrl+Wheel` / pinch zoom
  - Editable jump-to-page input, `Ctrl+F` in-document search, fullscreen (`F`), and 90° page rotation (`R`)
- **Musician & Sheet Music Features**:
  - **Lighting Modes** (zero-cost GPU filters): Paper, Off-White, Warm, and Dark (pit mode)
  - **Optional Screen Wake Lock** (eye icon toggle) to keep the display awake while playing
  - **Cover Page Offset** (`[1]`, `[2 | 3]`, `[4 | 5]`) and **Rolling Page Turns** (`[2 | 3] → [3 | 4]`)
  - **Auto-Trim Margins** that enlarges notation edge-to-edge inside the standard page frame
  - **Foot-pedal support** (`Space` / `Shift+Space`, `PageUp` / `PageDown`, `Arrow` keys) and optional **Edge Tap Page Turns**
  - Persists preferences and last-opened page per document in `localStorage`
- **Low-Resource Performance**:
  - Virtualized page rendering with canvas memory release for far-offscreen pages
  - Zero-flash double-buffered canvas painting and capped HiDPI scaling (max 2× DPR / 16 MP budget)
  - Idle-aware page prefetching that pauses automatically in background tabs
  - Lazy text selection and clickable annotation layers (skipped on textless scanned pages)

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `ArrowLeft` / `ArrowUp` | Previous page |
| `ArrowRight` / `ArrowDown` | Next page |
| `PageUp` / `Shift+Space` | Previous spread (or 1 page in Rolling Turn mode) |
| `PageDown` / `Space` | Next spread (or 1 page in Rolling Turn mode) |
| `Home` / `End` | First / last page |
| `Ctrl+F` / `Cmd+F` | Search in document |
| `F` | Toggle fullscreen |
| `R` | Rotate pages 90° |
| `Ctrl+Wheel` | Cursor-anchored zoom |
| `Escape` | Close search bar or View Options menu |

## Local Development

```bash
# Install dependencies
npm install

# Run dev server
npm run dev

# Build for production
npm run build

# Lint
npm run lint

# Preview production build
npm run preview
```

## Tech Stack

- **React 19** & **TypeScript**
- **Vite 7** & **Tailwind CSS v4**
- **PDF.js v5** (legacy build with bundled local worker for broad browser compatibility)
- **PWA** (`manifest.json` + lightweight offline Service Worker)

## CORS Limitations

Some remote PDF URLs may be blocked by CORS headers on the remote server. If a URL cannot be loaded directly, download the PDF and open it via file upload or drag-and-drop.

## License

MIT
