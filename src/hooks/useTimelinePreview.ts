import { useState, useRef, useCallback, useEffect } from "react";
import { useSettingsStore } from "../store/settingsStore";
import { useVideoStore } from "../store/videoStore";
import {
  LocalMediaPreviewEngine,
  PREVIEW_WIDTH,
} from "../services/LocalMediaPreviewEngine";
import {
  calculateTimelineHoverCoordinates,
  getPreviewBucketTime,
} from "../services/timelineGeometry";

interface UseTimelinePreviewOptions {
  duration: number;
}

export function useTimelinePreview({ duration }: UseTimelinePreviewOptions) {
  const isEnabled = useSettingsStore((state) => state.enableTimelineHoverPreview);
  const mediaSrc = useVideoStore((state) => state.mediaSrc);

  const [isHovering, setIsHovering] = useState(false);
  const [hoverTime, setHoverTime] = useState(0);
  const [anchorX, setAnchorX] = useState(0);
  const [previewFrame, setPreviewFrame] = useState<HTMLCanvasElement | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LocalMediaPreviewEngine | null>(null);
  const activeBucketRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isEnabled || !mediaSrc) {
      engineRef.current?.dispose();
      engineRef.current = null;
      setPreviewFrame(null);
      return;
    }

    const engine = new LocalMediaPreviewEngine(mediaSrc);
    engineRef.current = engine;
    const unsubscribe = engine.subscribe((canvas, bucketTime) => {
      if (
        activeBucketRef.current === null ||
        Math.abs(bucketTime - activeBucketRef.current) <= 5
      ) {
        setPreviewFrame(canvas);
      }
    });

    return () => {
      unsubscribe();
      engine.dispose();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
      setPreviewFrame(null);
    };
  }, [mediaSrc, isEnabled]);

  const updatePreviewAt = useCallback(
    (clientX: number) => {
      if (!trackRef.current || !duration || duration <= 0) return;

      const trackRect = trackRef.current.getBoundingClientRect();
      const containerRect = containerRef.current
        ? containerRef.current.getBoundingClientRect()
        : null;

      const { targetTime, clampedAnchorX } = calculateTimelineHoverCoordinates({
        clientX,
        trackRect,
        containerRect,
        duration,
        previewWidth: isEnabled ? PREVIEW_WIDTH : 70,
        safeMargin: 12,
      });

      setAnchorX(clampedAnchorX);
      setHoverTime(targetTime);

      if (isEnabled && engineRef.current) {
        activeBucketRef.current = getPreviewBucketTime(targetTime, duration);
        const frame = engineRef.current.requestFrame(targetTime, duration);
        if (frame) {
          setPreviewFrame(frame);
        }
      }
    },
    [duration, isEnabled]
  );

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!duration || duration <= 0) return;
      setIsHovering(true);
      updatePreviewAt(e.clientX);
    },
    [duration, updatePreviewAt]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!duration || duration <= 0) return;
      updatePreviewAt(e.clientX);
    },
    [duration, updatePreviewAt]
  );

  const handleMouseLeave = useCallback(() => {
    setIsHovering(false);
    activeBucketRef.current = null;
  }, []);

  return {
    trackRef,
    containerRef,
    isHovering,
    hoverTime,
    anchorX,
    previewFrame,
    isEnabled,
    handlers: {
      onMouseEnter: handleMouseEnter,
      onMouseMove: handleMouseMove,
      onMouseLeave: handleMouseLeave,
    },
  };
}
