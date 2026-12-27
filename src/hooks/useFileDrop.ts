import { useEffect } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { playbackController } from "../services/PlaybackController";
import { useUiStore } from "../store/uiStore";

/**
 * Listens for native OS drag-and-drop events (files or folders) onto the window.
 */
export function useFileDrop() {
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        const ui = useUiStore.getState();
        const payload = event.payload;

        if (payload.type === "enter" || payload.type === "over") {
          ui.setIsDragOver(true);
        } else if (payload.type === "leave") {
          ui.setIsDragOver(false);
        } else if (payload.type === "drop") {
          ui.setIsDragOver(false);
          const firstPath = payload.paths[0];
          if (firstPath) {
            playbackController.openDroppedPath(firstPath, {
              autoCloseSidebarInImmersive: true,
            });
          }
        }
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch((err) => {
        console.warn("Failed to register drag-drop listener:", err);
      });

    return () => {
      cancelled = true;
      unlisten?.();
      useUiStore.getState().setIsDragOver(false);
    };
  }, []);
}
