import { beforeEach, describe, expect, it } from "vitest";
import { useHistoryStore } from "../historyStore";

describe("historyStore", () => {
  beforeEach(() => {
    useHistoryStore.getState().clearAll();
  });

  it("maintains referential stability for allIds and updates progress in O(1)", () => {
    const store = useHistoryStore.getState();
    store.recordFolderLoaded("C:/Videos/ShowA", "ShowA", 12);

    const ids1 = useHistoryStore.getState().allIds;
    const ids2 = useHistoryStore.getState().allIds;
    expect(ids1).toBe(ids2);
    expect(ids1).toEqual(["C:/Videos/ShowA"]);

    useHistoryStore.getState().updateProgress("C:/Videos/ShowA", "05.mp4", "05", 600, 1440);
    const record = useHistoryStore.getState().byId["C:/Videos/ShowA"];
    expect(record.lastItemId).toBe("05.mp4");
    expect(record.lastItemTitle).toBe("05");
    expect(record.itemProgressMap["05.mp4"].percentage).toBe(42);
    expect(record.itemProgressMap["05.mp4"].isCompleted).toBe(false);
  });

  it("moves recently played folder to top and removes cleanly", () => {
    const store = useHistoryStore.getState();
    store.recordFolderLoaded("C:/Videos/A", "A", 1);
    store.recordFolderLoaded("C:/Videos/B", "B", 1);
    expect(useHistoryStore.getState().allIds).toEqual(["C:/Videos/B", "C:/Videos/A"]);

    store.recordItemPlayed("C:/Videos/A", "01.mp4", "01");
    expect(useHistoryStore.getState().allIds).toEqual(["C:/Videos/A", "C:/Videos/B"]);

    store.removeEntry("C:/Videos/A");
    expect(useHistoryStore.getState().allIds).toEqual(["C:/Videos/B"]);
    expect(useHistoryStore.getState().byId["C:/Videos/A"]).toBeUndefined();
  });
});
