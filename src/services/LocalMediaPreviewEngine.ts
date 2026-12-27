import { computeContainRect, getPreviewBucketTime } from "./timelineGeometry";
import { findBestPlaceholderBucket } from "./previewSelection";

export const PREVIEW_WIDTH = 160;
export const PREVIEW_HEIGHT = 90;
const MAX_CACHE_ENTRIES = 120;
const PREWARM_TARGET_SAMPLES = 24;
const PREWARM_INTERVAL_MS = 350;
const FRAME_PRESENT_TIMEOUT_MS = 90;

export type PreviewFrameListener = (canvas: HTMLCanvasElement, bucketTime: number) => void;

type JobKind = "user" | "prewarm";

interface VideoWithRVFC extends HTMLVideoElement {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
}

export interface FrameLookupResult {
  readonly frame: HTMLCanvasElement;
  readonly bucket: number;
}

/**
 * Flicker-free local offscreen-video fallback preview engine.
 *
 * Guarantees:
 * 1. Dual `requestVideoFrameCallback` + `seeked` synchronization (with timeout safety net)
 *    so `drawImage()` never captures Chromium's stale previous GPU video frame.
 * 2. Pure Latest-Wins scheduling (zero debounce starvation during slow hover sweeps).
 * 3. Silent idle pre-warming (populates cache only; never emits unrelated frames to UI).
 * 4. Decoder Yielding while main video is scrubbing.
 */
export class LocalMediaPreviewEngine {
  private readonly video: VideoWithRVFC;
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
  private activeJobKind: JobKind | null = null;
  private activeSeekToken = 0;
  private pendingBucket: number | null = null;
  private durationHint = 0;

  private prewarmTimer: ReturnType<typeof setTimeout> | null = null;
  private presentFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private rvfcHandle: number | null = null;
  private seekedArrived = false;
  private framePresented = false;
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

    this.video = document.createElement("video") as VideoWithRVFC;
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

  public setPaused(paused: boolean): void {
    this.isPausedForMain = paused;
    if (paused) {
      this.clearPrewarmTimer();
    } else {
      this.pumpSeekQueue();
      this.schedulePrewarm();
    }
  }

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
   * Requests a frame for `time`.
   * - On exact cache hit: returns immediately with `{ frame, bucket }`.
   * - On cache miss: schedules immediate Latest-Wins seek and returns a placeholder ONLY if
   *   a cached bucket is strictly closer than `displayedBucket` (preventing backward jumps).
   */
  public requestFrame(
    time: number,
    duration: number,
    displayedBucket: number | null
  ): FrameLookupResult | null {
    if (this.isDisposed || duration <= 0) return null;
    this.durationHint = duration;

    const bucket = getPreviewBucketTime(time, duration);
    const hit = this.cache.get(bucket);
    if (hit) {
      this.cache.delete(bucket);
      this.cache.set(bucket, hit);
      return { frame: hit, bucket };
    }

    // Pure Latest-Wins: seek immediately when idle; overwrite pending slot when busy.
    this.pendingBucket = bucket;
    this.pumpSeekQueue();

    const bestBucket = findBestPlaceholderBucket(
      this.cache.keys(),
      displayedBucket,
      bucket
    );
    if (bestBucket !== null) {
      const placeholder = this.cache.get(bestBucket);
      if (placeholder) {
        return { frame: placeholder, bucket: bestBucket };
      }
    }
    return null;
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    this.activeSeekToken++;
    this.clearPrewarmTimer();
    this.clearPresentWaiters();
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
    if (this.isDisposed || !this.isSeeking) return;
    this.seekedArrived = true;

    if (this.framePresented) {
      this.finalizeActiveSeek(this.activeSeekToken);
      return;
    }

    // Safety fallback in case rVFC does not fire (e.g. seek resolved to the same decoded frame).
    const token = this.activeSeekToken;
    this.clearPresentFallbackTimer();
    this.presentFallbackTimer = setTimeout(() => {
      this.presentFallbackTimer = null;
      this.finalizeActiveSeek(token);
    }, FRAME_PRESENT_TIMEOUT_MS);
  };

  private readonly handleError = (): void => {
    this.clearPresentWaiters();
    this.isSeeking = false;
    this.activeBucket = null;
    this.activeJobKind = null;
    this.pendingBucket = null;
  };

  private finalizeActiveSeek(token: number): void {
    if (this.isDisposed || !this.isSeeking || token !== this.activeSeekToken) return;

    this.clearPresentWaiters();
    const bucket = this.activeBucket;
    const jobKind = this.activeJobKind;
    this.isSeeking = false;
    this.activeBucket = null;
    this.activeJobKind = null;

    if (
      bucket !== null &&
      this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      this.video.videoWidth > 0 &&
      this.video.videoHeight > 0
    ) {
      const frame = this.captureCurrentFrame();
      this.storeInCache(bucket, frame);

      // Only user hover requests emit directly to the UI; prewarm stays silent.
      if (jobKind === "user") {
        for (const listener of this.listeners) {
          listener(frame, bucket);
        }
      }
    }

    if (!this.isPausedForMain) {
      this.pumpSeekQueue();
      this.schedulePrewarm();
    }
  }

  private pumpSeekQueue(): void {
    if (
      this.isDisposed ||
      !this.isMetadataReady ||
      this.isSeeking ||
      this.isPausedForMain
    ) {
      return;
    }

    const targetBucket = this.pendingBucket;
    this.pendingBucket = null;

    if (targetBucket === null) return;
    if (this.cache.has(targetBucket)) return;

    this.executeSeek(targetBucket, "user");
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
      if (this.pendingBucket !== null) {
        this.pumpSeekQueue();
        return;
      }
      while (this.prewarmQueue.length > 0) {
        const nextBucket = this.prewarmQueue.shift()!;
        if (!this.cache.has(nextBucket)) {
          this.executeSeek(nextBucket, "prewarm");
          break;
        }
      }
    }, PREWARM_INTERVAL_MS);
  }

  private executeSeek(targetBucket: number, kind: JobKind): void {
    const maxDuration =
      Number.isFinite(this.video.duration) && this.video.duration > 0
        ? this.video.duration
        : this.durationHint;
    if (maxDuration <= 0) return;

    const clampedTime = Math.max(0, Math.min(maxDuration - 0.05, targetBucket));
    this.clearPresentWaiters();

    const token = ++this.activeSeekToken;
    this.isSeeking = true;
    this.activeBucket = targetBucket;
    this.activeJobKind = kind;
    this.seekedArrived = false;
    this.framePresented = false;

    // Register requestVideoFrameCallback BEFORE mutating currentTime so it fires
    // only after Chromium's GPU compositor presents the newly decoded frame.
    if (typeof this.video.requestVideoFrameCallback === "function") {
      this.rvfcHandle = this.video.requestVideoFrameCallback(() => {
        this.rvfcHandle = null;
        if (token !== this.activeSeekToken) return;
        this.framePresented = true;
        if (this.seekedArrived) {
          this.finalizeActiveSeek(token);
        }
      });
    } else {
      this.framePresented = true;
    }

    try {
      this.video.currentTime = clampedTime;
    } catch {
      this.clearPresentWaiters();
      this.isSeeking = false;
      this.activeBucket = null;
      this.activeJobKind = null;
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

  private clearPrewarmTimer(): void {
    if (this.prewarmTimer !== null) {
      clearTimeout(this.prewarmTimer);
      this.prewarmTimer = null;
    }
  }

  private clearPresentFallbackTimer(): void {
    if (this.presentFallbackTimer !== null) {
      clearTimeout(this.presentFallbackTimer);
      this.presentFallbackTimer = null;
    }
  }

  private clearPresentWaiters(): void {
    this.clearPresentFallbackTimer();
    if (
      this.rvfcHandle !== null &&
      typeof this.video.cancelVideoFrameCallback === "function"
    ) {
      this.video.cancelVideoFrameCallback(this.rvfcHandle);
      this.rvfcHandle = null;
    }
  }
}
