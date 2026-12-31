import type { PDFPageProxy } from 'pdfjs-dist';

export interface CropBox {
  /** Fraction trimmed from left edge (0..0.48) */
  left: number;
  /** Fraction trimmed from top edge (0..0.48) */
  top: number;
  /** Fraction trimmed from right edge (0..0.48) */
  right: number;
  /** Fraction trimmed from bottom edge (0..0.48) */
  bottom: number;
}

export const EMPTY_CROP_BOX: CropBox = { left: 0, top: 0, right: 0, bottom: 0 };

export interface ContentFitTransform {
  /** Uniform enlargement factor (>= 1) to fill the standard page frame with trimmed content */
  contentScale: number;
  /** Horizontal offset (in page-frame units) to center the enlarged content */
  offsetX: number;
  /** Vertical offset (in page-frame units) to center the enlarged content */
  offsetY: number;
}

/**
 * Compute uniform enlargement scale and centering offsets so a page's trimmed ink
 * region fills the standard page frame (Letter/A4) with minimal whitespace and no distortion.
 */
export function computeContentFitTransform(
  cropBox: CropBox | undefined,
  frameWidth: number,
  frameHeight: number
): ContentFitTransform {
  if (!cropBox) {
    return { contentScale: 1, offsetX: 0, offsetY: 0 };
  }
  const contentW = Math.max(0.04, 1 - cropBox.left - cropBox.right);
  const contentH = Math.max(0.04, 1 - cropBox.top - cropBox.bottom);
  const contentScale = Math.min(1 / contentW, 1 / contentH);
  const enlargedW = frameWidth * contentScale;
  const enlargedH = frameHeight * contentScale;
  const padX = (frameWidth - contentW * enlargedW) / 2;
  const padY = (frameHeight - contentH * enlargedH) / 2;

  return {
    contentScale,
    offsetX: padX - cropBox.left * enlargedW,
    offsetY: padY - cropBox.top * enlargedH,
  };
}

const MAX_CROP_INSET = 0.48;
const CROP_PADDING = 0;
const INK_LUMINANCE_THRESHOLD = 235;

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
export async function detectPageCropBox(
  page: PDFPageProxy,
  signal?: AbortSignal,
  rotation: number = 0,
  onRenderTask?: (task: ReturnType<PDFPageProxy['render']> | null) => void
): Promise<CropBox> {
  if (signal?.aborted) return EMPTY_CROP_BOX;
  const effectiveRotation = (page.rotate + rotation) % 360;
  const viewport = page.getViewport({ scale: 0.35, rotation: effectiveRotation });
  const width = Math.max(1, Math.floor(viewport.width));
  const height = Math.max(1, Math.floor(viewport.height));

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;

  let renderTask: ReturnType<PDFPageProxy['render']> | null = null;
  const onAbort = () => {
    renderTask?.cancel();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx || signal?.aborted) return EMPTY_CROP_BOX;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    renderTask = page.render({
      canvas: offscreen,
      canvasContext: ctx,
      viewport,
    });
    onRenderTask?.(renderTask);
    await renderTask.promise;
    if (signal?.aborted) return EMPTY_CROP_BOX;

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
    onRenderTask?.(null);
    signal?.removeEventListener('abort', onAbort);
    offscreen.width = 0;
    offscreen.height = 0;
  }
}
