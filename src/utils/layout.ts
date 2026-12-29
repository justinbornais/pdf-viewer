/**
 * Calculate the optimal number of pages to display per view
 * based on viewport dimensions and page aspect ratio
 */
export function calculatePagesPerView(
  viewportWidth: number,
  viewportHeight: number,
  pageAspectRatio: number,
  minPageWidth: number = 400
): number {
  const safeMinPageWidth = Math.max(1, minPageWidth);
  const safeAspectRatio = pageAspectRatio > 0 && Number.isFinite(pageAspectRatio) ? pageAspectRatio : 0.707;
  const availableWidth = Math.max(safeMinPageWidth, viewportWidth - 40); // padding
  const availableHeight = Math.max(1, viewportHeight - 120); // toolbar + margins

  // Calculate max pages that fit horizontally (always at least 1 to prevent division by zero)
  let pagesPerRow = Math.max(1, Math.floor(availableWidth / safeMinPageWidth));

  // Verify pages fit vertically at this count
  const pageWidth = availableWidth / pagesPerRow;
  const pageHeight = pageWidth / safeAspectRatio;

  if (pageHeight > availableHeight) {
    // Pages too tall, reduce count
    pagesPerRow = Math.max(1, pagesPerRow - 1);
  }

  // Cap at 5 pages for readability
  return Math.max(1, Math.min(5, pagesPerRow));
}
