import { computeContainRect, getPreviewBucketTime } from "./timelineGeometry";

export const PREVIEW_WIDTH = 160;
export const PREVIEW_HEIGHT = 90;
const MAX_CACHE_ENTRIES = 120;
const PREWARM_TARGET_SAMPLES = 24;
const PREWARM_INTERVAL_MS = 350;
const SEEK_DEBOUNCE_MS = 35;

export type PreviewFrameListener = (canvas: HTMLCanvasElement, bucketTime: number) => void;

/**
 * Smart local offscreen-video fallback preview engine (used when system FFmpeg is unavailable).
 *
 * Key optimizations:
 * 1. Decoder Yielding: immediately pauses offscreen decoding while the main video scrubs or seeks.
 * 2. Idle Pre-warming: gently samples evenly spaced frames across the timeline during playback.
 * 3. Debounced Latest-Wins scheduling: prevents wasted mid-sweep GOP decodes.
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
  private isPausedForMain = false;
  private activeBucket: number | null = null;
  private pendingBucket: number | null = null;
  private durationHint = 0;

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private prewarmTimer: ReturnType<typeof setTimeout> | null = null;
  private prewarmQueue: number[] = [];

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
   * Yields the hardware decoder to the main `<video>` while scrubbing or seeking.
   */
  public setPaused(paused: boolean): void {
    this.isPausedForMain = paused;
    if (paused) {
      this.clearDebounce();
      this.clearPrewarmTimer();
    } else {
      this.pumpSeekQueue();
      this.schedulePrewarm();
    }
  }

  /**
   * Schedules low-priority background sampling across the full timeline.
   */
  public startPrewarm(duration: number): void {
    if (this.isDisposed || !Number.isFinite(duration) || duration <= 0) return;
    this.durationHint = duration;
    if (this.prewarmQueue.length > 0) return;

    const count = Math.min(PREWARM_TARGET_SAMPLES, Math.max(4, Math.floor(duration / 5)));
    const step = duration / count;
    const seen = new Set<number>();
    for (let i = 0; i < count; i++) {
      const bucket = getPreviewBucketTime(i * step, duration);
      if (!seen.has(bucket) && !this.cache.has(bucket)) {
        seen.add(bucket);
        this.prewarmQueue.push(bucket);
      }
    }
    this.schedulePrewarm();
  }

  /**
   * Returns a cached frame immediately on hit, or the nearest cached frame as a
   * flicker-free placeholder while scheduling a debounced Latest-Wins seek.
   */
  public requestFrame(time: number, duration: number): HTMLCanvasElement | null {
    if (this.isDisposed || duration <= 0) return null;
    this.durationHint = duration;

    const bucket = getPreviewBucketTime(time, duration);
    const hit = this.cache.get(bucket);
    if (hit) {
      this.cache.delete(bucket);
      this.cache.set(bucket, hit);
      return hit;
    }

    this.pendingBucket = bucket;
    this.clearDebounce();
    if (!this.isPausedForMain) {
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        this.pumpSeekQueue();
      }, SEEK_DEBOUNCE_MS);
    }

    return this.findNearestCachedFrame(bucket);
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    this.clearDebounce();
    this.clearPrewarmTimer();
    this.prewarmQueue = [];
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
    if (Number.isFinite(this.video.duration) && this.video.duration > 0) {
      this.durationHint = this.video.duration;
    }
    this.pumpSeekQueue();
    this.schedulePrewarm();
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

    if (!this.isPausedForMain) {
      this.pumpSeekQueue();
      this.schedulePrewarm();
    }
  };

  private readonly handleError = (): void => {
    this.isSeeking = false;
    this.activeBucket = null;
    this.pendingBucket = null;
  };

  private pumpSeekQueue(): void {
    if (
      this.isDisposed ||
      !this.isMetadataReady ||
      this.isSeeking ||
      this.isPausedForMain
    ) {
      return;
    }

    let targetBucket: number | null = this.pendingBucket;
    this.pendingBucket = null;

    if (targetBucket === null) return;
    if (this.cache.has(targetBucket)) return;

    this.executeSeek(targetBucket);
  }

  private schedulePrewarm(): void {
    if (
      this.isDisposed ||
      this.isPausedForMain ||
      this.isSeeking ||
      this.prewarmTimer !== null ||
      this.prewarmQueue.length === 0
    ) {
      return;
    }

    this.prewarmTimer = setTimeout(() => {
      this.prewarmTimer = null;
      if (this.isDisposed || this.isPausedForMain || this.isSeeking || !this.isMetadataReady) {
        return;
      }
      // Always prioritize user hover requests over idle pre-warming.
      if (this.pendingBucket !== null) {
        this.pumpSeekQueue();
        return;
      }
      while (this.prewarmQueue.length > 0) {
        const nextBucket = this.prewarmQueue.shift()!;
        if (!this.cache.has(nextBucket)) {
          this.executeSeek(nextBucket);
          break;
        }
      }
    }, PREWARM_INTERVAL_MS);
  }

  private executeSeek(targetBucket: number): void {
    const maxDuration =
      Number.isFinite(this.video.duration) && this.video.duration > 0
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

  private clearDebounce(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private clearPrewarmTimer(): void {
    if (this.prewarmTimer !== null) {
      clearTimeout(this.prewarmTimer);
      this.prewarmTimer = null;
    }
  }
}
