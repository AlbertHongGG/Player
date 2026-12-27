import { useEffect } from "react";
import { useUiStore } from "../store/uiStore";
import { playbackController } from "../services/PlaybackController";

/**
 * Global application-level keyboard shortcuts.
 */
export function useGlobalHotkeys() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      // Ctrl+Shift+O: Import folder
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        playbackController.pickAndOpenFolder();
        return;
      }

      // Ctrl+O: Open single video file
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        playbackController.pickAndOpenFile();
        return;
      }

      // 'P' or 'p': Toggle playlist drawer / sidebar
      if ((e.key === "p" || e.key === "P") && !e.repeat && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        useUiStore.getState().toggleSidebar();
        return;
      }

      // 'I' or 'i': Toggle immersive mode
      if ((e.key === "i" || e.key === "I") && !e.repeat && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        useUiStore.getState().toggleImmersive();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
}
