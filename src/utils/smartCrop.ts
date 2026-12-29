import type { PDFPageProxy } from 'pdfjs-dist';

export interface CropBox {
  /** Fraction trimmed from left edge (0..0.35) */
  left: number;
  /** Fraction trimmed from top edge (0..0.35) */
  top: number;
  /** Fraction trimmed from right edge (0..0.35) */
  right: number;
  /** Fraction trimmed from bottom edge (0..0.35) */
  bottom: number;
}

export const EMPTY_CROP_BOX: CropBox = { left: 0, top: 0, right: 0, bottom: 0 };

const MAX_CROP_INSET = 0.35;
const CROP_PADDING = 0.025;
const INK_LUMINANCE_THRESHOLD = 245;

/**
 * Clamp a raw crop box so no inset exceeds MAX_CROP_INSET and no value is negative/NaN.
 */
export function clampCropBox(box: CropBox): CropBox {
  const clamp = (value: number) =>
    Number.isFinite(value) ? Math.max(0, Math.min(MAX_CROP_INSET, value)) : 0;

  return {
    left: clamp(box.left),
    top: clamp(box.top),
    right: clamp(box.right),
    bottom: clamp(box.bottom),
  };
}

/**
 * Detect ink bounding box on a low-resolution offscreen thumbnail of the page.
 * Returns normalized inset fractions to trim empty white margins safely.
 */
export async function detectPageCropBox(page: PDFPageProxy): Promise<CropBox> {
  const viewport = page.getViewport({ scale: 0.25 });
  const width = Math.max(1, Math.floor(viewport.width));
  const height = Math.max(1, Math.floor(viewport.height));

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;

  try {
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) return EMPTY_CROP_BOX;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const renderTask = page.render({
      canvas: offscreen,
      canvasContext: ctx,
      viewport,
    });
    await renderTask.promise;

    const { data } = ctx.getImageData(0, 0, width, height);
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x++) {
        const idx = rowOffset + x * 4;
        const luminance = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (luminance < INK_LUMINANCE_THRESHOLD) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return EMPTY_CROP_BOX;
    }

    return clampCropBox({
      left: minX / width - CROP_PADDING,
      top: minY / height - CROP_PADDING,
      right: (width - 1 - maxX) / width - CROP_PADDING,
      bottom: (height - 1 - maxY) / height - CROP_PADDING,
    });
  } catch {
    return EMPTY_CROP_BOX;
  } finally {
    offscreen.width = 0;
    offscreen.height = 0;
  }
}
