import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaybackSession } from "../types/bindings";
import { PlaybackController } from "./PlaybackController";
import { MediaElementBridge, type MediaElementHandle } from "./MediaElementBridge";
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

const folderA: PlaybackSession = {
  kind: "folder",
  rootPath: "C:/Videos/SeriesA",
  title: "SeriesA",
  items: [
    {
      id: "01.mp4",
      title: "01",
      fileName: "01.mp4",
      filePath: "C:/Videos/SeriesA/01.mp4",
      extension: "mp4",
      fileSize: 1000,
    },
    {
      id: "02.mp4",
      title: "02",
      fileName: "02.mp4",
      filePath: "C:/Videos/SeriesA/02.mp4",
      extension: "mp4",
      fileSize: 2000,
    },
  ],
};

const folderB: PlaybackSession = {
  kind: "folder",
  rootPath: "C:/Videos/SeriesB",
  title: "SeriesB",
  items: [
    {
      id: "01.mp4",
      title: "01",
      fileName: "01.mp4",
      filePath: "C:/Videos/SeriesB/01.mp4",
      extension: "mp4",
      fileSize: 3000,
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
      toMediaSrc: (p) => `media://${p}`,
    });

    const ok = await controller.openFile("C:/Videos/movie.mp4");
    expect(ok).toBe(true);
    expect(useSessionStore.getState().session?.kind).toBe("singleFile");
    expect(useVideoStore.getState().mediaSrc).toBe("media://C:/Videos/movie.mp4");
    expect(useHistoryStore.getState().allIds).toEqual([]);
  });

  it("flushes live video timestamp transactionally before switching folders", async () => {
    const bridge = new MediaElementBridge();
    let liveTime = 0;
    const handle: MediaElementHandle = {
      getSnapshot: () => {
        const src = useVideoStore.getState().mediaSrc;
        if (!src) return null;
        return {
          mediaSrc: src,
          currentTime: liveTime,
          duration: 1200,
          readyState: 4,
          paused: false,
        };
      },
      seekImmediate: (t) => {
        liveTime = t;
      },
      isSeeking: () => false,
      pauseForScrub: () => false,
      resumeAfterScrub: () => {},
    };
    bridge.attach(handle);

    const controller = new PlaybackController({
      bridge,
      openFolderCmd: vi.fn(async (path: string) => ({
        status: "ok" as const,
        data: path === folderA.rootPath ? folderA : folderB,
      })),
      toMediaSrc: (p) => `media://${p}`,
    });

    // Open SeriesA and advance live playback to 123.45s without pausing
    await controller.openFolder(folderA.rootPath);
    liveTime = 123.45;

    // Immediately switch to SeriesB — must flush 123.45s into SeriesA!
    await controller.openFolder(folderB.rootPath);
    expect(
      useHistoryStore.getState().byId[folderA.rootPath].itemProgressMap["01.mp4"].position
    ).toBe(123.45);

    // Advance SeriesB to 456.78s and switch back to SeriesA
    liveTime = 456.78;
    await controller.openFolder(folderA.rootPath);

    expect(
      useHistoryStore.getState().byId[folderB.rootPath].itemProgressMap["01.mp4"].position
    ).toBe(456.78);
    expect(useVideoStore.getState().initialSeekTime).toBe(123.45);
  });

  it("auto-advances to the next episode when the last watched one is completed", async () => {
    const controller = new PlaybackController({
      openFolderCmd: vi.fn(async () => ({ status: "ok" as const, data: folderA })),
      toMediaSrc: (p) => `media://${p}`,
    });

    useHistoryStore.getState().recordFolderLoaded(folderA.rootPath, folderA.title, 2);
    useHistoryStore.getState().updateProgress(folderA.rootPath, "01.mp4", "01", 1190, 1200);

    await controller.openFolder(folderA.rootPath);
    expect(useSessionStore.getState().activeItemId).toBe("02.mp4");
    expect(useVideoStore.getState().initialSeekTime).toBeNull();
  });

  it("ignores stale async openFolder responses when user switches rapidly", async () => {
    let resolveSlow!: (v: { status: "ok"; data: PlaybackSession }) => void;
    const slowPromise = new Promise<{ status: "ok"; data: PlaybackSession }>((res) => {
      resolveSlow = res;
    });

    const controller = new PlaybackController({
      openFolderCmd: vi.fn((path: string) =>
        path === folderA.rootPath
          ? slowPromise
          : Promise.resolve({ status: "ok" as const, data: folderB })
      ),
      toMediaSrc: (p) => `media://${p}`,
    });

    const pA = controller.openFolder(folderA.rootPath);
    const pB = controller.openFolder(folderB.rootPath);

    expect(await pB).toBe(true);
    expect(useSessionStore.getState().session?.rootPath).toBe(folderB.rootPath);

    // Now the older slow request resolves — it must be discarded!
    resolveSlow({ status: "ok", data: folderA });
    expect(await pA).toBe(false);
    expect(useSessionStore.getState().session?.rootPath).toBe(folderB.rootPath);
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
