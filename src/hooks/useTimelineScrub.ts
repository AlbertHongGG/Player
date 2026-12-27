import { useState, useRef, useCallback, useEffect } from "react";
import { mediaElementBridge } from "../services/MediaElementBridge";
import { playbackController } from "../services/PlaybackController";
import { useVideoStore } from "../store/videoStore";

interface UseTimelineScrubOptions {
  currentTime: number;
  duration: number;
  onScrubTimeChange?: (time: number) => void;
  onScrubEnd?: () => void;
}

/**
 * Coordinates 144fps visual slider dragging with event-driven silent-pause video scrubbing
 * and synchronized timeline preview tracking.
 */
export function useTimelineScrub({
  currentTime,
  duration,
  onScrubTimeChange,
  onScrubEnd,
}: UseTimelineScrubOptions) {
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const isScrubbingRef = useRef(false);

  const handleScrubChange = useCallback(
    (values: number[]) => {
      const target = Math.max(0, Math.min(duration || 0, values[0]));
      if (!isScrubbingRef.current) {
        isScrubbingRef.current = true;
        mediaElementBridge.beginScrub();
      }
      setScrubTime(target);
      mediaElementBridge.scrubTo(target);
      onScrubTimeChange?.(target);
    },
    [duration, onScrubTimeChange]
  );

  const handleScrubCommit = useCallback(
    (values: number[]) => {
      const target = Math.max(0, Math.min(duration || 0, values[0]));
      isScrubbingRef.current = false;
      setScrubTime(null);
      mediaElementBridge.endScrub(target);
      useVideoStore.getState().setCurrentTime(target);
      playbackController.flushCurrentProgress(target, duration);
      onScrubEnd?.();
    },
    [duration, onScrubEnd]
  );

  useEffect(() => {
    return () => {
      if (isScrubbingRef.current) {
        isScrubbingRef.current = false;
        mediaElementBridge.setScrubbing(false);
      }
    };
  }, []);

  return {
    displayTime: scrubTime !== null ? scrubTime : currentTime,
    isScrubbing: scrubTime !== null,
    onValueChange: handleScrubChange,
    onValueCommit: handleScrubCommit,
  };
}
