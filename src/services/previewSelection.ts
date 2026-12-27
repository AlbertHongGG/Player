/**
 * Pure monotonic frame-replacement policy for timeline hover previews.
 * Guarantees that the preview canvas NEVER flashes backward to an older/worse frame
 * while the user slowly moves across uncached buckets.
 */
export function shouldReplaceDisplayedFrame(
  displayedBucket: number | null,
  candidateBucket: number,
  targetBucket: number
): boolean {
  if (candidateBucket === targetBucket) return true;
  if (displayedBucket === null) return true;

  const candidateDist = Math.abs(candidateBucket - targetBucket);
  const currentDist = Math.abs(displayedBucket - targetBucket);
  return candidateDist < currentDist;
}

/**
 * Finds a cached bucket strictly closer to `targetBucket` than `displayedBucket`,
 * or `null` if the currently displayed frame should be held steady until decoding finishes.
 */
export function findBestPlaceholderBucket(
  cachedBuckets: Iterable<number>,
  displayedBucket: number | null,
  targetBucket: number
): number | null {
  let bestBucket: number | null = null;
  let bestDist =
    displayedBucket === null ? Infinity : Math.abs(displayedBucket - targetBucket);

  for (const bucket of cachedBuckets) {
    const dist = Math.abs(bucket - targetBucket);
    if (dist < bestDist) {
      bestDist = dist;
      bestBucket = bucket;
    }
  }

  return bestBucket;
}
