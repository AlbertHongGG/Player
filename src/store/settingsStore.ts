import { create } from "zustand";
import { persist } from "zustand/middleware";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

const STORAGE_KEY = "player_settings";
export const SETTINGS_SYNC_EVENT = "player:settings-sync";

export interface AppSettings {
  autoPlayNext: boolean;
  defaultImmersive: boolean;
  showTooltips: boolean;
  enableTimelineHoverPreview: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  autoPlayNext: true,
  defaultImmersive: false,
  showTooltips: true,
  enableTimelineHoverPreview: true,
};

export interface SettingsSyncPayload {
  sender: string;
  settings: AppSettings;
}

export interface SettingsStore extends AppSettings {
  applyPatch: (patch: Partial<AppSettings>, broadcast?: boolean) => void;
  setAutoPlayNext: (val: boolean) => void;
  setDefaultImmersive: (val: boolean) => void;
  setShowTooltips: (val: boolean) => void;
  setEnableTimelineHoverPreview: (val: boolean) => void;
}

function getWindowLabelSafe(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "test";
  }
}

function pickSettings(state: AppSettings): AppSettings {
  return {
    autoPlayNext: state.autoPlayNext,
    defaultImmersive: state.defaultImmersive,
    showTooltips: state.showTooltips,
    enableTimelineHoverPreview: state.enableTimelineHoverPreview,
  };
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_SETTINGS,

      applyPatch: (patch, broadcast = true) => {
        const nextSnapshot: AppSettings = { ...pickSettings(get()), ...patch };
        set(nextSnapshot);

        if (broadcast) {
          const payload: SettingsSyncPayload = {
            sender: getWindowLabelSafe(),
            settings: nextSnapshot,
          };
          emit<SettingsSyncPayload>(SETTINGS_SYNC_EVENT, payload).catch(() => {
            // Ignore in non-Tauri environments (e.g. unit tests)
          });
        }
      },

      setAutoPlayNext: (autoPlayNext) => get().applyPatch({ autoPlayNext }),
      setDefaultImmersive: (defaultImmersive) => get().applyPatch({ defaultImmersive }),
      setShowTooltips: (showTooltips) => get().applyPatch({ showTooltips }),
      setEnableTimelineHoverPreview: (enableTimelineHoverPreview) =>
        get().applyPatch({ enableTimelineHoverPreview }),
    }),
    {
      name: STORAGE_KEY,
    }
  )
);

/**
 * Applies a remote settings snapshot only if it originated from another window,
 * avoiding echo loops and localStorage rehydration races.
 */
export function handleRemoteSettingsSync(
  payload: SettingsSyncPayload,
  currentLabel: string = getWindowLabelSafe()
): boolean {
  if (!payload || payload.sender === currentLabel) return false;
  useSettingsStore.getState().applyPatch(payload.settings, false);
  return true;
}

if (typeof window !== "undefined") {
  listen<SettingsSyncPayload>(SETTINGS_SYNC_EVENT, (event) => {
    handleRemoteSettingsSync(event.payload);
  }).catch(() => {
    // Ignore outside Tauri runtime
  });
}
