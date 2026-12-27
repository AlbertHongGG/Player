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
}

/**
 * Direct bridge between application controllers/scrubbers and the mounted `<video>` element.
 * Eliminates Zustand -> React re-render -> useEffect round-trips during seeking and enables
 * synchronous transactional progress flushing right before switching videos or folders.
 */
export class MediaElementBridge {
  private handle: MediaElementHandle | null = null;
  private scrubbingListeners = new Set<(isScrubbing: boolean) => void>();
  private scrubbing = false;

  public attach(handle: MediaElementHandle): void {
    this.handle = handle;
  }

  public detach(handle: MediaElementHandle): void {
    if (this.handle === handle) {
      this.handle = null;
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
