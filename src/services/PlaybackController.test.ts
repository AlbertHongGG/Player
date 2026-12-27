import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaybackSession } from "../types/bindings";
import { PlaybackController } from "./PlaybackController";
import { useHistoryStore } from "../store/historyStore";
import { useSessionStore } from "../store/sessionStore";
import { useVideoStore } from "../store/videoStore";

const singleSession: PlaybackSession = {
  kind: "singleFile",
  rootPath: "C:/Videos/movie.mp4",
  title: "movie",
  items: [
    {
      id: "movie.mp4",
      title: "movie",
      fileName: "movie.mp4",
      filePath: "C:/Videos/movie.mp4",
      extension: "mp4",
      fileSize: 5000,
    },
  ],
};

const folderSession: PlaybackSession = {
  kind: "folder",
  rootPath: "C:/Videos/Series",
  title: "Series",
  items: [
    {
      id: "01.mp4",
      title: "01",
      fileName: "01.mp4",
      filePath: "C:/Videos/Series/01.mp4",
      extension: "mp4",
      fileSize: 1000,
    },
    {
      id: "02.mp4",
      title: "02",
      fileName: "02.mp4",
      filePath: "C:/Videos/Series/02.mp4",
      extension: "mp4",
      fileSize: 2000,
    },
  ],
};

describe("PlaybackController", () => {
  beforeEach(() => {
    useHistoryStore.getState().clearAll();
    useSessionStore.getState().clear();
    useVideoStore.getState().reset();
  });

  it("plays a single file without persisting it to history", async () => {
    const controller = new PlaybackController({
      openFileCmd: vi.fn(async () => ({ status: "ok" as const, data: singleSession })),
      toMediaSrc: (p) => `asset://${p}`,
    });

    const ok = await controller.openFile("C:/Videos/movie.mp4");
    expect(ok).toBe(true);
    expect(useSessionStore.getState().session?.kind).toBe("singleFile");
    expect(useVideoStore.getState().mediaSrc).toBe("asset://C:/Videos/movie.mp4");
    expect(useHistoryStore.getState().allIds).toEqual([]);
  });

  it("records folder sessions in history and resumes saved episode and position", async () => {
    const controller = new PlaybackController({
      openFolderCmd: vi.fn(async () => ({ status: "ok" as const, data: folderSession })),
      toMediaSrc: (p) => `asset://${p}`,
    });

    // Seed saved history on episode 2 at 345 seconds
    useHistoryStore.getState().recordFolderLoaded("C:/Videos/Series", "Series", 2);
    useHistoryStore.getState().updateProgress("C:/Videos/Series", "02.mp4", "02", 345, 1200);

    const ok = await controller.openFolder("C:/Videos/Series");
    expect(ok).toBe(true);
    expect(useSessionStore.getState().activeItemId).toBe("02.mp4");
    expect(useVideoStore.getState().mediaSrc).toBe("asset://C:/Videos/Series/02.mp4");
    expect(useVideoStore.getState().seekRequest?.time).toBe(345);
  });

  it("auto-advances to the next episode when the last watched one is completed", async () => {
    const controller = new PlaybackController({
      openFolderCmd: vi.fn(async () => ({ status: "ok" as const, data: folderSession })),
      toMediaSrc: (p) => `asset://${p}`,
    });

    useHistoryStore.getState().recordFolderLoaded("C:/Videos/Series", "Series", 2);
    useHistoryStore.getState().updateProgress("C:/Videos/Series", "01.mp4", "01", 1190, 1200);

    await controller.openFolder("C:/Videos/Series");
    expect(useSessionStore.getState().activeItemId).toBe("02.mp4");
    expect(useVideoStore.getState().seekRequest).toBeNull();
  });

  it("handles errors gracefully without crashing", async () => {
    const controller = new PlaybackController({
      openFolderCmd: vi.fn(async () => ({
        status: "error" as const,
        error: { kind: "pathNotFound" as const, message: "C:/Missing" },
      })),
    });

    const ok = await controller.openFolder("C:/Missing");
    expect(ok).toBe(false);
    expect(useSessionStore.getState().error).toContain("找不到指定路徑");
  });
});
