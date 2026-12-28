import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  handleRemoteSettingsSync,
  useSettingsStore,
} from "../settingsStore";

describe("settingsStore", () => {
  beforeEach(() => {
    useSettingsStore.getState().applyPatch(DEFAULT_SETTINGS, false);
  });

  it("updates local settings via patch and dedicated setters", () => {
    useSettingsStore.getState().setAutoPlayNext(false);
    useSettingsStore.getState().setEnableTimelineHoverPreview(false);

    const state = useSettingsStore.getState();
    expect(state.autoPlayNext).toBe(false);
    expect(state.enableTimelineHoverPreview).toBe(false);
    expect(state.showTooltips).toBe(true);
  });

  it("applies remote sync payload from another window and ignores self-echo", () => {
    const ignored = handleRemoteSettingsSync(
      {
        sender: "settings",
        settings: { ...DEFAULT_SETTINGS, defaultImmersive: true },
      },
      "settings"
    );
    expect(ignored).toBe(false);
    expect(useSettingsStore.getState().defaultImmersive).toBe(false);

    const applied = handleRemoteSettingsSync(
      {
        sender: "settings",
        settings: { ...DEFAULT_SETTINGS, defaultImmersive: true },
      },
      "main"
    );
    expect(applied).toBe(true);
    expect(useSettingsStore.getState().defaultImmersive).toBe(true);
  });
});
