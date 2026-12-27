import { useState, useRef, useCallback, useEffect } from "react";
import { mediaElementBridge } from "../services/MediaElementBridge";
import { useVideoStore } from "../store/videoStore";

/**
 * Decouples 144fps visual slider dragging from decoder seeking.
 * Uses seeked-gated Latest-Wins dispatch so local videos seek crisply without
 * flooding the decoder or letting `timeupdate` fight the user's thumb.
 */
export function useTimelineScrub(currentTime: number, duration: number) {
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const isScrubbingRef = useRef(false);

  const flushSeek = useCallback(() => {
    rafRef.current = null;
    const target = pendingSeekRef.current;
    if (target === null) return;
    if (mediaElementBridge.isSeeking()) {
      // Wait for next animation frame / commit so we never pile up seeks.
      rafRef.current = requestAnimationFrame(flushSeek);
      return;
    }
    pendingSeekRef.current = null;
    mediaElementBridge.seekImmediate(target);
    useVideoStore.getState().setCurrentTime(target);
  }, []);

  const handleScrubChange = useCallback(
    (values: number[]) => {
      const target = Math.max(0, Math.min(duration || 0, values[0]));
      if (!isScrubbingRef.current) {
        isScrubbingRef.current = true;
        mediaElementBridge.setScrubbing(true);
      }
      setScrubTime(target);
      pendingSeekRef.current = target;
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(flushSeek);
      }
    },
    [duration, flushSeek]
  );

  const handleScrubCommit = useCallback(
    (values: number[]) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      pendingSeekRef.current = null;

      const target = Math.max(0, Math.min(duration || 0, values[0]));
      mediaElementBridge.seekImmediate(target);
      useVideoStore.getState().setCurrentTime(target);

      isScrubbingRef.current = false;
      mediaElementBridge.setScrubbing(false);
      setScrubTime(null);
    },
    [duration]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (isScrubbingRef.current) {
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
