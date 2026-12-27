export interface MediaSnapshot {
  readonly mediaSrc: string;
  readonly currentTime: number;
  readonly duration: number;
  readonly readyState: number;
  readonly paused: boolean;
}

export interface MediaElementHandle {
  getSnapshot: () => MediaSnapshot | null;
  seekImmediate: (time: number) => void;
  isSeeking: () => boolean;
  pauseForScrub: () => boolean;
  resumeAfterScrub: () => void;
}

/**
 * Direct bridge between application controllers/scrubbers and the mounted `<video>` element.
 *
 * Responsibilities:
 * 1. Synchronous progress snapshots for transactional history flushing.
 * 2. Silent pause/resume + `seeked`-event-driven Latest-Wins scrubbing so dragging the
 *    progress bar updates video frames smoothly in real time without audio-buffer stalls.
 * 3. Broadcasting scrub state so fallback preview engines yield the hardware decoder.
 */
export class MediaElementBridge {
  private handle: MediaElementHandle | null = null;
  private scrubbingListeners = new Set<(isScrubbing: boolean) => void>();
  private scrubbing = false;
  private wasPlayingBeforeScrub = false;
  private pendingScrubTime: number | null = null;

  public attach(handle: MediaElementHandle): void {
    this.handle = handle;
  }

  public detach(handle: MediaElementHandle): void {
    if (this.handle === handle) {
      this.handle = null;
      this.pendingScrubTime = null;
      this.wasPlayingBeforeScrub = false;
      this.setScrubbing(false);
    }
  }

  public getSnapshot(): MediaSnapshot | null {
    return this.handle ? this.handle.getSnapshot() : null;
  }

  public seekImmediate(time: number): boolean {
    if (!this.handle) return false;
    this.handle.seekImmediate(time);
    return true;
  }

  public isSeeking(): boolean {
    return this.handle ? this.handle.isSeeking() : false;
  }

  public isScrubbing(): boolean {
    return this.scrubbing;
  }

  public beginScrub(): void {
    if (this.scrubbing) return;
    this.wasPlayingBeforeScrub = this.handle ? this.handle.pauseForScrub() : false;
    this.pendingScrubTime = null;
    this.setScrubbing(true);
  }

  /**
   * Event-driven Latest-Wins seek while dragging:
   * - If decoder is idle, seeks immediately with 0ms delay.
   * - If decoder is busy, stores only the latest target to dispatch on `notifySeeked()`.
   */
  public scrubTo(time: number): void {
    if (!this.handle) return;
    if (!this.handle.isSeeking()) {
      this.pendingScrubTime = null;
      this.handle.seekImmediate(time);
    } else {
      this.pendingScrubTime = time;
    }
  }

  public notifySeeked(): void {
    if (!this.handle || this.pendingScrubTime === null) return;
    const nextTime = this.pendingScrubTime;
    this.pendingScrubTime = null;
    this.handle.seekImmediate(nextTime);
  }

  public endScrub(finalTime: number): void {
    this.pendingScrubTime = null;
    if (this.handle) {
      this.handle.seekImmediate(finalTime);
      if (this.wasPlayingBeforeScrub) {
        this.handle.resumeAfterScrub();
      }
    }
    this.wasPlayingBeforeScrub = false;
    this.setScrubbing(false);
  }

  public setScrubbing(next: boolean): void {
    if (this.scrubbing === next) return;
    this.scrubbing = next;
    for (const listener of this.scrubbingListeners) {
      listener(next);
    }
  }

  public subscribeScrubbing(listener: (isScrubbing: boolean) => void): () => void {
    this.scrubbingListeners.add(listener);
    return () => {
      this.scrubbingListeners.delete(listener);
    };
  }
}

export const mediaElementBridge = new MediaElementBridge();
