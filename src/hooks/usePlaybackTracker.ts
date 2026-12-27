import { useEffect, useRef, useCallback } from "react";
import { useVideoStore } from "../store/videoStore";
import { useSessionStore, selectActiveItem } from "../store/sessionStore";
import { useHistoryStore } from "../store/historyStore";
import { isTrackableSession } from "../domain/history/rules";

const THROTTLE_INTERVAL_MS = 5000;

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

export function usePlaybackTracker({
  videoRef,
}: UsePlaybackTrackerProps): PlaybackTrackerHandlers {
  const lastSaveTimeRef = useRef<number>(0);
  const setCurrentTime = useVideoStore((s) => s.setCurrentTime);

  const saveCurrentProgress = useCallback(
    (explicitPos?: number, explicitDur?: number) => {
      const video = videoRef.current;
      const sessionState = useSessionStore.getState();
      if (!video || !isTrackableSession(sessionState.session)) return;

      const currentItem = selectActiveItem(sessionState);
      if (!currentItem) return;

      const currentTime = explicitPos !== undefined ? explicitPos : video.currentTime;
      const duration = explicitDur !== undefined ? explicitDur : video.duration;
      if (Number.isNaN(duration) || duration <= 0) return;

      useHistoryStore.getState().updateProgress(
        sessionState.session.rootPath,
        currentItem.id,
        currentItem.title,
        currentTime,
        duration
      );
      lastSaveTimeRef.current = Date.now();
    },
    [videoRef]
  );

  const onPause = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      saveCurrentProgress(video.currentTime, video.duration);
    }
  }, [videoRef, saveCurrentProgress]);

  const onSeeked = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      saveCurrentProgress(video.currentTime, video.duration);
    }
  }, [videoRef, saveCurrentProgress]);

  const onEnded = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      saveCurrentProgress(video.duration, video.duration);
    }
  }, [videoRef, saveCurrentProgress]);

  const onTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);

    const now = Date.now();
    if (now - lastSaveTimeRef.current >= THROTTLE_INTERVAL_MS) {
      saveCurrentProgress(video.currentTime, video.duration);
    }
  }, [videoRef, setCurrentTime, saveCurrentProgress]);

  useEffect(() => {
    const handleFlush = () => {
      const video = videoRef.current;
      if (video) {
        saveCurrentProgress(video.currentTime, video.duration);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        handleFlush();
      }
    };

    window.addEventListener("beforeunload", handleFlush);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("beforeunload", handleFlush);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [videoRef, saveCurrentProgress]);

  return {
    onPause,
    onSeeked,
    onEnded,
    onTimeUpdate,
    saveNow: () => saveCurrentProgress(),
  };
}
