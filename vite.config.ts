import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PDFJS_ASSET_DIRS = ['wasm', 'cmaps', 'standard_fonts', 'iccs'] as const;

function getMimeType(filePath: string): string {
  if (filePath.endsWith('.wasm')) return 'application/wasm';
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'application/javascript';
  if (filePath.endsWith('.pfb') || filePath.endsWith('.ttf') || filePath.endsWith('.bcmap') || filePath.endsWith('.icc')) {
    return 'application/octet-stream';
  }
  return 'application/octet-stream';
}

/**
 * Serves PDF.js v5 auxiliary assets (JBIG2/OpenJPEG/QCMS WASM decoders, CMaps,
 * standard fonts, and ICC profiles) in dev and copies them into dist/pdfjs/ on build.
 */
function pdfjsAssetsPlugin(): Plugin {
  const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
  const distPdfjsRoot = path.resolve(__dirname, 'dist/pdfjs');

  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const reqPath = (req.url || '').split('?')[0].replace(/^\/+/, '');
        const resolved = path.resolve(pdfjsRoot, reqPath);
        if (!resolved.startsWith(pdfjsRoot) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
          next();
          return;
        }
        res.setHeader('Content-Type', getMimeType(resolved));
        fs.createReadStream(resolved).pipe(res);
      });
    },
    closeBundle() {
      for (const dir of PDFJS_ASSET_DIRS) {
        const src = path.join(pdfjsRoot, dir);
        const dest = path.join(distPdfjsRoot, dir);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true });
        }
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pdfjsAssetsPlugin()],
  base: '/',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        manualChunks: {
          'pdfjs': ['pdfjs-dist/legacy/build/pdf.mjs'],
        },
      },
    },
  },
});
