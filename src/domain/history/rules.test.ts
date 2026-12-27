import { describe, expect, it } from "vitest";
import type { MediaFile, PlaybackSession } from "../../types/bindings";
import type { FolderHistoryRecord } from "./types";
import {
  calculateProgress,
  getResumeTime,
  isTrackableSession,
  resolveInitialItem,
} from "./rules";

const makeItem = (id: string): MediaFile => ({
  id,
  title: id.replace(/\.mp4$/, ""),
  fileName: id,
  filePath: `C:/Videos/${id}`,
  extension: "mp4",
  fileSize: 1024,
});

describe("history domain rules", () => {
  it("tracks only folder sessions", () => {
    const single: PlaybackSession = {
      kind: "singleFile",
      rootPath: "C:/Videos/01.mp4",
      title: "01",
      items: [makeItem("01.mp4")],
    };
    const folder: PlaybackSession = {
      kind: "folder",
      rootPath: "C:/Videos",
      title: "Videos",
      items: [makeItem("01.mp4")],
    };
    expect(isTrackableSession(single)).toBe(false);
    expect(isTrackableSession(folder)).toBe(true);
    expect(isTrackableSession(null)).toBe(false);
  });

  it("calculates progress and resume time accurately", () => {
    const shortWatch = calculateProgress("01.mp4", "01", 1, 1440);
    expect(shortWatch.percentage).toBe(1);
    expect(shortWatch.isCompleted).toBe(false);
    expect(getResumeTime(shortWatch)).toBeNull();

    const midWatch = calculateProgress("01.mp4", "01", 500, 1440);
    expect(midWatch.percentage).toBe(35);
    expect(midWatch.isCompleted).toBe(false);
    expect(getResumeTime(midWatch)).toBe(500);

    const completed = calculateProgress("01.mp4", "01", 1350, 1440);
    expect(completed.isCompleted).toBe(true);
    expect(getResumeTime(completed)).toBeNull();

    const nearEnd = calculateProgress("01.mp4", "01", 1420, 1440);
    expect(nearEnd.isCompleted).toBe(true);
    expect(getResumeTime(nearEnd)).toBeNull();
  });

  it("resolves initial item using explicit id, resume, auto-advance, and fallback", () => {
    const items = [makeItem("01.mp4"), makeItem("02.mp4"), makeItem("03.mp4")];

    expect(resolveInitialItem(items, null, "03.mp4")?.id).toBe("03.mp4");

    const inProgressHistory: FolderHistoryRecord = {
      folderPath: "C:/Videos",
      title: "Videos",
      totalItems: 3,
      lastItemId: "02.mp4",
      lastItemTitle: "02",
      lastWatchedAt: 1000,
      itemProgressMap: {
        "02.mp4": calculateProgress("02.mp4", "02", 120, 600, 1000),
      },
    };
    expect(resolveInitialItem(items, inProgressHistory)?.id).toBe("02.mp4");

    const completedHistory: FolderHistoryRecord = {
      ...inProgressHistory,
      itemProgressMap: {
        "02.mp4": calculateProgress("02.mp4", "02", 590, 600, 1000),
      },
    };
    expect(resolveInitialItem(items, completedHistory)?.id).toBe("03.mp4");

    const removedFileHistory: FolderHistoryRecord = {
      ...inProgressHistory,
      lastItemId: "deleted.mp4",
    };
    expect(resolveInitialItem(items, removedFileHistory)?.id).toBe("01.mp4");
  });
});
