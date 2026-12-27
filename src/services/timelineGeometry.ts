export interface ClampedCoordinateParams {
  clientX: number;
  trackRect: Pick<DOMRect, "left" | "width">;
  containerRect: Pick<DOMRect, "left" | "right"> | null;
  duration: number;
  previewWidth: number;
  safeMargin?: number;
}

export interface ClampedCoordinateResult {
  targetTime: number;
  clampedAnchorX: number;
}

/**
 * Pure boundary-clamped coordinate calculation for timeline hover cards.
 */
export function calculateTimelineHoverCoordinates({
  clientX,
  trackRect,
  containerRect,
  duration,
  previewWidth,
  safeMargin = 12,
}: ClampedCoordinateParams): ClampedCoordinateResult {
  if (trackRect.width <= 0 || duration <= 0) {
    return { targetTime: 0, clampedAnchorX: 0 };
  }

  const rawX = clientX - trackRect.left;
  const ratio = Math.max(0, Math.min(1, rawX / trackRect.width));
  const targetTime = ratio * duration;

  const halfWidth = previewWidth / 2;
  const minAnchorX = containerRect
    ? containerRect.left - trackRect.left + halfWidth + safeMargin
    : halfWidth + safeMargin;
  const maxAnchorX = containerRect
    ? containerRect.right - trackRect.left - halfWidth - safeMargin
    : trackRect.width - halfWidth - safeMargin;

  const clampedAnchorX =
    minAnchorX > maxAnchorX
      ? trackRect.width / 2
      : Math.max(minAnchorX, Math.min(maxAnchorX, rawX));

  return { targetTime, clampedAnchorX };
}

/**
 * Adaptive sampling interval (seconds) based on total video duration.
 * Keeps cache hit-rate high for long videos while remaining crisp for short clips.
 */
export function getPreviewInterval(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 1;
  if (duration <= 300) return 1;   // <= 5 min
  if (duration <= 1800) return 2;  // <= 30 min
  return 5;                        // > 30 min
}

export function getPreviewBucketTime(time: number, duration: number): number {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  const interval = getPreviewInterval(duration);
  const clamped = Math.max(0, Math.min(duration, time));
  const bucketIndex = Math.floor(clamped / interval);
  return Math.min(duration, bucketIndex * interval);
}

/**
 * Computes letterboxed ("contain") destination rectangle for drawing a video frame
 * into a fixed-size preview canvas without aspect-ratio distortion.
 */
export function computeContainRect(
  srcWidth: number,
  srcHeight: number,
  destWidth: number,
  destHeight: number
): { x: number; y: number; width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0 || destWidth <= 0 || destHeight <= 0) {
    return { x: 0, y: 0, width: destWidth, height: destHeight };
  }

  const srcRatio = srcWidth / srcHeight;
  const destRatio = destWidth / destHeight;

  if (srcRatio > destRatio) {
    const width = destWidth;
    const height = destWidth / srcRatio;
    return { x: 0, y: (destHeight - height) / 2, width, height };
  }

  const height = destHeight;
  const width = destHeight * srcRatio;
  return { x: (destWidth - width) / 2, y: 0, width, height };
}
