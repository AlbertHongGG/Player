import {
  commands,
  type MediaError,
  type MediaFile,
  type PlaybackSession,
  type PreviewSprite,
} from "../types/bindings";
import { formatMediaError } from "../domain/media/formatters";
import {
  getResumeTime,
  isTrackableSession,
  resolveInitialItem,
} from "../domain/history/rules";
import { fileDialogService } from "./fileDialogService";
import { mediaElementBridge, type MediaElementBridge } from "./MediaElementBridge";
import { toMediaProtocolUrl } from "./mediaUri";
import { getHistoryItemSync, useHistoryStore } from "../store/historyStore";
import { useNotifyStore } from "../store/notifyStore";
import { selectActiveItem, useSessionStore } from "../store/sessionStore";
import { useSettingsStore } from "../store/settingsStore";
import { useUiStore } from "../store/uiStore";
import { useVideoStore } from "../store/videoStore";
import { formatTime } from "../utils/time";

export interface OpenSessionOptions {
  itemId?: string;
  autoCloseSidebarInImmersive?: boolean;
}

export interface PlaybackControllerDeps {
  openFileCmd: (
    path: string
  ) => Promise<{ status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }>;
  openFolderCmd: (
    path: string
  ) => Promise<{ status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }>;
  openPathCmd: (
    path: string
  ) => Promise<{ status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }>;
  generateSpriteCmd: (
    filePath: string,
    duration: number
  ) => Promise<
    { status: "ok"; data: PreviewSprite | null } | { status: "error"; error: MediaError }
  >;
  pickFile: () => Promise<string | null>;
  pickFolder: () => Promise<string | null>;
  toMediaSrc: (filePath: string) => string;
  bridge: MediaElementBridge;
}

const defaultDeps: PlaybackControllerDeps = {
  openFileCmd: (path) => commands.openFile(path),
  openFolderCmd: (path) => commands.openFolder(path),
  openPathCmd: (path) => commands.openPath(path),
  generateSpriteCmd: (filePath, duration) => commands.generatePreviewSprite(filePath, duration),
  pickFile: () => fileDialogService.pickVideoFile(),
  pickFolder: () => fileDialogService.pickFolder(),
  toMediaSrc: (filePath) => toMediaProtocolUrl(filePath),
  bridge: mediaElementBridge,
};

/**
 * Application-layer coordinator orchestrating cross-store playback workflows.
 * Guarantees exact progress persistence by flushing the live `<video>` snapshot
 * synchronously BEFORE any session or episode transition.
 */
export class PlaybackController {
  private readonly deps: PlaybackControllerDeps;
  private loadSessionSeq = 0;
  private spriteRequestSeq = 0;

  constructor(deps: Partial<PlaybackControllerDeps> = {}) {
    this.deps = { ...defaultDeps, ...deps };
  }

  /**
   * Synchronously persists the active folder item's exact playback timestamp.
   * Validates that the live `<video>` element's `mediaSrc` still matches the
   * active session item to prevent cross-session contamination.
   */
  public flushCurrentProgress(explicitPos?: number, explicitDur?: number): boolean {
    const sessionState = useSessionStore.getState();
    if (!isTrackableSession(sessionState.session)) return false;

    const activeItem = selectActiveItem(sessionState);
    const expectedSrc = useVideoStore.getState().mediaSrc;
    if (!activeItem || !expectedSrc) return false;

    const snapshot = this.deps.bridge.getSnapshot();
    if (!snapshot) return false;
    if (snapshot.mediaSrc !== expectedSrc) return false;
    if (snapshot.readyState < 1) return false;

    const position = explicitPos !== undefined ? explicitPos : snapshot.currentTime;
    const duration = explicitDur !== undefined ? explicitDur : snapshot.duration;
    if (!Number.isFinite(duration) || duration <= 0) return false;

    useHistoryStore.getState().updateProgress(
      sessionState.session.rootPath,
      activeItem.id,
      activeItem.title,
      Math.max(0, Math.min(duration, position)),
      duration
    );
    return true;
  }

  public async pickAndOpenFile(): Promise<boolean> {
    const path = await this.deps.pickFile();
    if (!path) return false;
    return this.openFile(path);
  }

  public async pickAndOpenFolder(): Promise<boolean> {
    const path = await this.deps.pickFolder();
    if (!path) return false;
    return this.openFolder(path);
  }

  public async openFile(path: string, options?: OpenSessionOptions): Promise<boolean> {
    return this.loadSession(() => this.deps.openFileCmd(path), options);
  }

  public async openFolder(path: string, options?: OpenSessionOptions): Promise<boolean> {
    return this.loadSession(() => this.deps.openFolderCmd(path), options);
  }

  public async openDroppedPath(path: string, options?: OpenSessionOptions): Promise<boolean> {
    return this.loadSession(() => this.deps.openPathCmd(path), options);
  }

  private async loadSession(
    loader: () => Promise<
      { status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }
    >,
    options?: OpenSessionOptions
  ): Promise<boolean> {
    const reqSeq = ++this.loadSessionSeq;

    // Capture the outgoing video's exact timestamp BEFORE any async switch or store mutation.
    this.flushCurrentProgress();

    const sessionStore = useSessionStore.getState();
    const notify = useNotifyStore.getState();

    sessionStore.setIsLoading(true);
    sessionStore.setError(null);

    try {
      const result = await loader();
      // Discard stale response if user already triggered a newer openFile/openFolder request.
      if (reqSeq !== this.loadSessionSeq) return false;

      if (result.status === "error") {
        const message = formatMediaError(result.error);
        sessionStore.setError(message);
        sessionStore.setIsLoading(false);
        notify.show(message, "error");
        return false;
      }

      // Flush once more in case playback continued while the folder was being scanned.
      this.flushCurrentProgress();
      this.activateSession(result.data, options);
      sessionStore.setIsLoading(false);
      return true;
    } catch (err) {
      if (reqSeq !== this.loadSessionSeq) return false;
      const message = `開啟媒體失敗：${String(err)}`;
      sessionStore.setError(message);
      sessionStore.setIsLoading(false);
      notify.show(message, "error");
      return false;
    }
  }

  private activateSession(session: PlaybackSession, options?: OpenSessionOptions): void {
    const sessionStore = useSessionStore.getState();
    const uiStore = useUiStore.getState();
    const notify = useNotifyStore.getState();

    const isFolder = isTrackableSession(session);
    const historyEntry = isFolder ? getHistoryItemSync(session.rootPath) : undefined;

    if (isFolder) {
      useHistoryStore
        .getState()
        .recordFolderLoaded(session.rootPath, session.title, session.items.length);
      notify.show(`已匯入「${session.title}」（共 ${session.items.length} 部影片）`, "success");
    } else {
      notify.show(`正在播放「${session.title}」`, "success");
    }

    const initialItem = resolveInitialItem(session.items, historyEntry, options?.itemId);
    sessionStore.setSession(session, initialItem?.id ?? null);
    uiStore.setSidebarTab("nowPlaying");

    if (initialItem) {
      this.playItem(initialItem, { announceResume: true, skipFlush: true });
    } else {
      useVideoStore.getState().reset();
    }

    if (options?.autoCloseSidebarInImmersive && uiStore.isImmersive && uiStore.isSidebarOpen) {
      uiStore.setSidebarOpen(false);
    }
  }

  public playItem(
    item: MediaFile,
    options?: {
      announceResume?: boolean;
      closeSidebarInImmersive?: boolean;
      skipFlush?: boolean;
    }
  ): void {
    if (!options?.skipFlush) {
      this.flushCurrentProgress();
    }

    // Invalidate any in-flight preview sprite response from the previous video.
    this.spriteRequestSeq++;

    const session = useSessionStore.getState().session;
    const videoStore = useVideoStore.getState();
    const notify = useNotifyStore.getState();

    useSessionStore.getState().setActiveItemId(item.id);

    let resumeTime: number | null = null;
    if (isTrackableSession(session)) {
      useHistoryStore.getState().recordItemPlayed(session.rootPath, item.id, item.title);

      const historyEntry = getHistoryItemSync(session.rootPath);
      const progress = historyEntry?.itemProgressMap[item.id];
      resumeTime = getResumeTime(progress);
    }

    const mediaSrc = this.deps.toMediaSrc(item.filePath);
    videoStore.setMediaSource(mediaSrc, item.filePath, resumeTime);
    videoStore.setIsPlaying(true);

    if (options?.announceResume && resumeTime !== null) {
      notify.show(`已恢復至上次觀看位置：${formatTime(resumeTime)}`, "info");
    }

    if (options?.closeSidebarInImmersive) {
      const uiStore = useUiStore.getState();
      if (uiStore.isImmersive && uiStore.isSidebarOpen) {
        uiStore.setSidebarOpen(false);
      }
    }
  }

  public async requestPreviewSprite(filePath: string, duration: number): Promise<void> {
    if (!useSettingsStore.getState().enableTimelineHoverPreview) return;
    if (!filePath || !Number.isFinite(duration) || duration <= 0) return;

    const seq = ++this.spriteRequestSeq;
    try {
      const res = await this.deps.generateSpriteCmd(filePath, duration);
      if (seq !== this.spriteRequestSeq) return;
      if (useVideoStore.getState().mediaFilePath !== filePath) return;

      if (res.status === "ok" && res.data) {
        useVideoStore.getState().setPreviewSprite(res.data);
      }
    } catch {
      // Silently stay on smart fallback preview engine if sprite generation fails.
    }
  }

  public playNextItem(): boolean {
    const { session, activeItemId } = useSessionStore.getState();
    if (!session || !activeItemId) return false;

    const currentIndex = session.items.findIndex((item) => item.id === activeItemId);
    if (currentIndex !== -1 && currentIndex < session.items.length - 1) {
      const next = session.items[currentIndex + 1];
      useNotifyStore.getState().show(`自動播放下一部：${next.title}`, "info");
      this.playItem(next);
      return true;
    }
    return false;
  }

  public playPreviousItem(): boolean {
    const { session, activeItemId } = useSessionStore.getState();
    if (!session || !activeItemId) return false;

    const currentIndex = session.items.findIndex((item) => item.id === activeItemId);
    if (currentIndex > 0) {
      const prev = session.items[currentIndex - 1];
      this.playItem(prev);
      return true;
    }
    return false;
  }

  public closeSession(): void {
    this.loadSessionSeq++;
    this.flushCurrentProgress();
    this.spriteRequestSeq++;
    useSessionStore.getState().clear();
    useVideoStore.getState().reset();
  }
}

export const playbackController = new PlaybackController();
