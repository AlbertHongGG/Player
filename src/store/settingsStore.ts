import { create } from "zustand";
import { persist } from "zustand/middleware";
import { listen } from "@tauri-apps/api/event";

const STORAGE_KEY = "player_settings";

export interface SettingsStore {
  autoPlayNext: boolean;
  defaultImmersive: boolean;
  showTooltips: boolean;
  enableTimelineHoverPreview: boolean;
  setAutoPlayNext: (val: boolean) => void;
  setDefaultImmersive: (val: boolean) => void;
  setShowTooltips: (val: boolean) => void;
  setEnableTimelineHoverPreview: (val: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      autoPlayNext: true,
      defaultImmersive: false,
      showTooltips: true,
      enableTimelineHoverPreview: true,
      setAutoPlayNext: (autoPlayNext) => set({ autoPlayNext }),
      setDefaultImmersive: (defaultImmersive) => set({ defaultImmersive }),
      setShowTooltips: (showTooltips) => set({ showTooltips }),
      setEnableTimelineHoverPreview: (enableTimelineHoverPreview) =>
        set({ enableTimelineHoverPreview }),
    }),
    {
      name: STORAGE_KEY,
    }
  )
);

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      useSettingsStore.persist.rehydrate();
    }
  });

  listen("setting-changed", () => {
    useSettingsStore.persist.rehydrate();
  }).catch((err) => {
    console.warn("Could not register setting-changed listener:", err);
  });
}
