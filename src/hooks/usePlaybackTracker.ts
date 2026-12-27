import { useEffect, useRef, useCallback } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useVideoStore } from "../store/videoStore";
import { playbackController } from "../services/PlaybackController";

const PERIODIC_SAVE_INTERVAL_MS = 1500;

interface UsePlaybackTrackerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

export interface PlaybackTrackerHandlers {
  onPause: () => void;
  onSeeked: () => void;
  onEnded: () => void;
  onTimeUpdate: () => void;
  saveNow: () => void;
}

/**
 * Delegates all persistence writes through `playbackController.flushCurrentProgress()`
 * so there is exactly one authoritative, identity-checked save path.
 */
export function usePlaybackTracker({
  videoRef,
}: UsePlaybackTrackerProps): PlaybackTrackerHandlers {
  const lastSaveTimeRef = useRef<number>(0);
  const setCurrentTime = useVideoStore((s) => s.setCurrentTime);

  const saveNow = useCallback((explicitPos?: number, explicitDur?: number) => {
    if (playbackController.flushCurrentProgress(explicitPos, explicitDur)) {
      lastSaveTimeRef.current = Date.now();
    }
  }, []);

  const onPause = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      saveNow(video.currentTime, video.duration);
    }
  }, [videoRef, saveNow]);

  const onSeeked = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      saveNow(video.currentTime, video.duration);
    }
  }, [videoRef, saveNow]);

  const onEnded = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      saveNow(video.duration, video.duration);
    }
  }, [videoRef, saveNow]);

  const onTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);

    const now = Date.now();
    if (now - lastSaveTimeRef.current >= PERIODIC_SAVE_INTERVAL_MS) {
      saveNow(video.currentTime, video.duration);
    }
  }, [videoRef, setCurrentTime, saveNow]);

  useEffect(() => {
    const handleFlush = () => {
      playbackController.flushCurrentProgress();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        handleFlush();
      }
    };

    window.addEventListener("beforeunload", handleFlush);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let unlistenClose: (() => void) | null = null;
    let cancelled = false;

    getCurrentWindow()
      .onCloseRequested(() => {
        handleFlush();
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlistenClose = fn;
        }
      })
      .catch(() => {
        // Ignore in non-Tauri environments (e.g. unit tests)
      });

    return () => {
      cancelled = true;
      unlistenClose?.();
      window.removeEventListener("beforeunload", handleFlush);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return {
    onPause,
    onSeeked,
    onEnded,
    onTimeUpdate,
    saveNow: () => saveNow(),
  };
}
