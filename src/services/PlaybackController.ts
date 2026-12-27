import { convertFileSrc } from "@tauri-apps/api/core";
import { commands, type MediaError, type MediaFile, type PlaybackSession } from "../types/bindings";
import { formatMediaError } from "../domain/media/formatters";
import {
  getResumeTime,
  isTrackableSession,
  resolveInitialItem,
} from "../domain/history/rules";
import { fileDialogService } from "./fileDialogService";
import { getHistoryItemSync, useHistoryStore } from "../store/historyStore";
import { useNotifyStore } from "../store/notifyStore";
import { useSessionStore } from "../store/sessionStore";
import { useUiStore } from "../store/uiStore";
import { useVideoStore } from "../store/videoStore";
import { formatTime } from "../utils/time";

export interface OpenSessionOptions {
  itemId?: string;
  autoCloseSidebarInImmersive?: boolean;
}

export interface PlaybackControllerDeps {
  openFileCmd: (path: string) => Promise<{ status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }>;
  openFolderCmd: (path: string) => Promise<{ status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }>;
  openPathCmd: (path: string) => Promise<{ status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }>;
  pickFile: () => Promise<string | null>;
  pickFolder: () => Promise<string | null>;
  toMediaSrc: (filePath: string) => string;
}

const defaultDeps: PlaybackControllerDeps = {
  openFileCmd: (path) => commands.openFile(path),
  openFolderCmd: (path) => commands.openFolder(path),
  openPathCmd: (path) => commands.openPath(path),
  pickFile: () => fileDialogService.pickVideoFile(),
  pickFolder: () => fileDialogService.pickFolder(),
  toMediaSrc: (filePath) => convertFileSrc(filePath),
};

/**
 * Application-layer coordinator orchestrating cross-store playback workflows.
 * Keeps individual Zustand stores decoupled and enforces the rule that
 * only folder sessions persist to history.
 */
export class PlaybackController {
  private readonly deps: PlaybackControllerDeps;

  constructor(deps: Partial<PlaybackControllerDeps> = {}) {
    this.deps = { ...defaultDeps, ...deps };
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
    loader: () => Promise<{ status: "ok"; data: PlaybackSession } | { status: "error"; error: MediaError }>,
    options?: OpenSessionOptions
  ): Promise<boolean> {
    const sessionStore = useSessionStore.getState();
    const notify = useNotifyStore.getState();

    sessionStore.setIsLoading(true);
    sessionStore.setError(null);

    try {
      const result = await loader();
      if (result.status === "error") {
        const message = formatMediaError(result.error);
        sessionStore.setError(message);
        sessionStore.setIsLoading(false);
        notify.show(message, "error");
        return false;
      }

      this.activateSession(result.data, options);
      sessionStore.setIsLoading(false);
      return true;
    } catch (err) {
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
      this.playItem(initialItem, { announceResume: true });
    } else {
      useVideoStore.getState().reset();
    }

    if (options?.autoCloseSidebarInImmersive && uiStore.isImmersive && uiStore.isSidebarOpen) {
      uiStore.setSidebarOpen(false);
    }
  }

  public playItem(
    item: MediaFile,
    options?: { announceResume?: boolean; closeSidebarInImmersive?: boolean }
  ): void {
    const session = useSessionStore.getState().session;
    const videoStore = useVideoStore.getState();
    const notify = useNotifyStore.getState();

    useSessionStore.getState().setActiveItemId(item.id);

    let resumeTime: number | null = null;
    if (isTrackableSession(session)) {
      useHistoryStore
        .getState()
        .recordItemPlayed(session.rootPath, item.id, item.title);

      const historyEntry = getHistoryItemSync(session.rootPath);
      const progress = historyEntry?.itemProgressMap[item.id];
      resumeTime = getResumeTime(progress);
    }

    const mediaSrc = this.deps.toMediaSrc(item.filePath);
    videoStore.setMediaSrc(mediaSrc, resumeTime);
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
    useSessionStore.getState().clear();
    useVideoStore.getState().reset();
  }
}

export const playbackController = new PlaybackController();
