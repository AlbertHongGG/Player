import { computeContainRect, getPreviewBucketTime } from "./timelineGeometry";

export const PREVIEW_WIDTH = 160;
export const PREVIEW_HEIGHT = 90;
const MAX_CACHE_ENTRIES = 120;

export type PreviewFrameListener = (canvas: HTMLCanvasElement, bucketTime: number) => void;

/**
 * Local offscreen-video thumbnail preview engine.
 *
 * Uses a muted, independent HTMLVideoElement and a bounded LRU cache of
 * offscreen HTMLCanvasElement frames drawn exclusively via `drawImage()`
 * (zero CORS/taint issues, zero FFmpeg dependency, zero HTTP server).
 */
export class LocalMediaPreviewEngine {
  private readonly video: HTMLVideoElement;
  private readonly cache = new Map<number, HTMLCanvasElement>();
  private readonly listeners = new Set<PreviewFrameListener>();
  private readonly width: number;
  private readonly height: number;
  private readonly maxEntries: number;

  private isDisposed = false;
  private isMetadataReady = false;
  private isSeeking = false;
  private activeBucket: number | null = null;
  private pendingBucket: number | null = null;
  private durationHint = 0;

  constructor(
    src: string,
    width: number = PREVIEW_WIDTH,
    height: number = PREVIEW_HEIGHT,
    maxEntries: number = MAX_CACHE_ENTRIES
  ) {
    this.width = width;
    this.height = height;
    this.maxEntries = maxEntries;

    this.video = document.createElement("video");
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.preload = "metadata";
    this.video.src = src;

    this.video.addEventListener("loadedmetadata", this.handleLoadedMetadata);
    this.video.addEventListener("seeked", this.handleSeeked);
    this.video.addEventListener("error", this.handleError);
  }

  public subscribe(listener: PreviewFrameListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Requests a preview frame for the given playback time.
   * Returns a cached frame immediately on hit, or the nearest cached frame as a
   * flicker-free placeholder while scheduling a Latest-Wins seek.
   */
  public requestFrame(time: number, duration: number): HTMLCanvasElement | null {
    if (this.isDisposed || duration <= 0) return null;
    this.durationHint = duration;

    const bucket = getPreviewBucketTime(time, duration);
    const hit = this.cache.get(bucket);
    if (hit) {
      // Refresh LRU position
      this.cache.delete(bucket);
      this.cache.set(bucket, hit);
      return hit;
    }

    this.pendingBucket = bucket;
    this.pumpSeekQueue();

    return this.findNearestCachedFrame(bucket);
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    this.listeners.clear();
    this.video.removeEventListener("loadedmetadata", this.handleLoadedMetadata);
    this.video.removeEventListener("seeked", this.handleSeeked);
    this.video.removeEventListener("error", this.handleError);
    this.video.removeAttribute("src");
    this.video.load();

    for (const canvas of this.cache.values()) {
      canvas.width = 0;
      canvas.height = 0;
    }
    this.cache.clear();
  }

  private readonly handleLoadedMetadata = (): void => {
    if (this.isDisposed) return;
    this.isMetadataReady = true;
    this.pumpSeekQueue();
  };

  private readonly handleSeeked = (): void => {
    if (this.isDisposed) return;
    const bucket = this.activeBucket;
    this.isSeeking = false;
    this.activeBucket = null;

    if (bucket !== null && this.video.videoWidth > 0 && this.video.videoHeight > 0) {
      const frame = this.captureCurrentFrame();
      this.storeInCache(bucket, frame);
      for (const listener of this.listeners) {
        listener(frame, bucket);
      }
    }

    this.pumpSeekQueue();
  };

  private readonly handleError = (): void => {
    this.isSeeking = false;
    this.activeBucket = null;
    this.pendingBucket = null;
  };

  private pumpSeekQueue(): void {
    if (this.isDisposed || !this.isMetadataReady || this.isSeeking) return;
    if (this.pendingBucket === null) return;

    const targetBucket = this.pendingBucket;
    this.pendingBucket = null;

    if (this.cache.has(targetBucket)) return;

    const maxDuration = Number.isFinite(this.video.duration) && this.video.duration > 0
      ? this.video.duration
      : this.durationHint;
    if (maxDuration <= 0) return;

    const clampedTime = Math.max(0, Math.min(maxDuration - 0.05, targetBucket));
    this.isSeeking = true;
    this.activeBucket = targetBucket;

    try {
      this.video.currentTime = clampedTime;
    } catch {
      this.isSeeking = false;
      this.activeBucket = null;
    }
  }

  private captureCurrentFrame(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext("2d");

    if (ctx) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, this.width, this.height);
      const rect = computeContainRect(
        this.video.videoWidth,
        this.video.videoHeight,
        this.width,
        this.height
      );
      ctx.drawImage(this.video, rect.x, rect.y, rect.width, rect.height);
    }

    return canvas;
  }

  private storeInCache(bucket: number, canvas: HTMLCanvasElement): void {
    if (this.cache.has(bucket)) {
      this.cache.delete(bucket);
    }
    this.cache.set(bucket, canvas);

    if (this.cache.size > this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = this.cache.get(oldestKey);
        this.cache.delete(oldestKey);
        if (evicted) {
          evicted.width = 0;
          evicted.height = 0;
        }
      }
    }
  }

  private findNearestCachedFrame(bucket: number): HTMLCanvasElement | null {
    let bestCanvas: HTMLCanvasElement | null = null;
    let bestDist = Infinity;

    for (const [key, canvas] of this.cache.entries()) {
      const dist = Math.abs(key - bucket);
      if (dist < bestDist) {
        bestDist = dist;
        bestCanvas = canvas;
      }
    }

    return bestCanvas;
  }
}
