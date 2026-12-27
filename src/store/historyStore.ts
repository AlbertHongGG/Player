import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { FolderHistoryRecord } from "../domain/history/types";
import { calculateProgress, MAX_HISTORY_ENTRIES } from "../domain/history/rules";

const STORAGE_KEY = "player_history";

export interface HistoryState {
  byId: Record<string, FolderHistoryRecord>;
  allIds: string[]; // Folder paths sorted by lastWatchedAt DESC

  recordFolderLoaded: (folderPath: string, title: string, totalItems: number) => void;
  recordItemPlayed: (folderPath: string, itemId: string, itemTitle: string) => void;
  updateProgress: (
    folderPath: string,
    itemId: string,
    itemTitle: string,
    position: number,
    duration: number
  ) => void;
  removeEntry: (folderPath: string) => void;
  clearAll: () => void;
}

export const useHistoryStore = create<HistoryState>()(
  persist(
    (set) => ({
      byId: {},
      allIds: [],

      recordFolderLoaded: (folderPath, title, totalItems) => {
        set((state) => {
          const existing = state.byId[folderPath];
          const updatedRecord: FolderHistoryRecord = existing
            ? {
                ...existing,
                title: title || existing.title,
                totalItems,
              }
            : {
                folderPath,
                title,
                totalItems,
                lastItemId: "",
                lastItemTitle: "",
                lastWatchedAt: Date.now(),
                itemProgressMap: {},
              };

          const nextById = { ...state.byId, [folderPath]: updatedRecord };
          const nextAllIds = state.allIds.includes(folderPath)
            ? state.allIds
            : [folderPath, ...state.allIds];

          if (nextAllIds.length > MAX_HISTORY_ENTRIES) {
            const prunedIds = nextAllIds.slice(0, MAX_HISTORY_ENTRIES);
            const prunedById: Record<string, FolderHistoryRecord> = {};
            for (const id of prunedIds) {
              if (nextById[id]) prunedById[id] = nextById[id];
            }
            return { byId: prunedById, allIds: prunedIds };
          }

          return { byId: nextById, allIds: nextAllIds };
        });
      },

      recordItemPlayed: (folderPath, itemId, itemTitle) => {
        set((state) => {
          const existing = state.byId[folderPath];
          if (!existing) return state;

          const updatedRecord: FolderHistoryRecord = {
            ...existing,
            lastItemId: itemId,
            lastItemTitle: itemTitle,
            lastWatchedAt: Date.now(),
          };

          const nextById = { ...state.byId, [folderPath]: updatedRecord };
          const nextAllIds = [
            folderPath,
            ...state.allIds.filter((id) => id !== folderPath),
          ];

          return { byId: nextById, allIds: nextAllIds };
        });
      },

      updateProgress: (folderPath, itemId, itemTitle, position, duration) => {
        set((state) => {
          const existing = state.byId[folderPath];
          if (!existing) return state;

          const progress = calculateProgress(itemId, itemTitle, position, duration);
          const updatedRecord: FolderHistoryRecord = {
            ...existing,
            lastItemId: itemId,
            lastItemTitle: itemTitle,
            lastWatchedAt: progress.updatedAt,
            itemProgressMap: {
              ...existing.itemProgressMap,
              [itemId]: progress,
            },
          };

          return {
            byId: {
              ...state.byId,
              [folderPath]: updatedRecord,
            },
          };
        });
      },

      removeEntry: (folderPath) => {
        set((state) => {
          if (!state.byId[folderPath]) return state;

          const nextById = { ...state.byId };
          delete nextById[folderPath];
          const nextAllIds = state.allIds.filter((id) => id !== folderPath);

          return { byId: nextById, allIds: nextAllIds };
        });
      },

      clearAll: () => set({ byId: {}, allIds: [] }),
    }),
    {
      name: STORAGE_KEY,
    }
  )
);

export const useHistoryIds = (): string[] => useHistoryStore((s) => s.allIds);

export const useHistoryCount = (): number => useHistoryStore((s) => s.allIds.length);

export const useHistoryItem = (
  folderPath: string | null | undefined
): FolderHistoryRecord | undefined =>
  useHistoryStore((s) => (folderPath ? s.byId[folderPath] : undefined));

export const getHistoryItemSync = (
  folderPath: string
): FolderHistoryRecord | undefined => useHistoryStore.getState().byId[folderPath];

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      useHistoryStore.persist.rehydrate();
    }
  });
}
