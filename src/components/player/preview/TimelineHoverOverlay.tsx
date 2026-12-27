import React, { useEffect, useImperativeHandle, useRef, useState, forwardRef, useCallback } from "react";
import { useSettingsStore } from "../../../store/settingsStore";
import { useVideoStore } from "../../../store/videoStore";
import { mediaElementBridge } from "../../../services/MediaElementBridge";
import { playbackController } from "../../../services/PlaybackController";
import { toMediaProtocolUrl } from "../../../services/mediaUri";
import {
  LocalMediaPreviewEngine,
  PREVIEW_HEIGHT,
  PREVIEW_WIDTH,
} from "../../../services/LocalMediaPreviewEngine";
import {
  calculateTimelineHoverCoordinates,
  getPreviewBucketTime,
} from "../../../services/timelineGeometry";
import { shouldReplaceDisplayedFrame } from "../../../services/previewSelection";
import { formatTime } from "../../../utils/time";

export interface TimelineHoverHandle {
  showAtClientX: (clientX: number) => void;
  showAtTime: (time: number) => void;
  hide: () => void;
}

interface TimelineHoverOverlayProps {
  trackRef: React.RefObject<HTMLDivElement | null>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  duration: number;
}

/**
 * Isolated, zero-rerender timeline preview overlay.
 *
 * - Supports both pointer hover (`showAtClientX`) and slider drag (`showAtTime`),
 *   keeping the card locked to the thumb even under Radix pointer capture.
 * - Renders directly into `<canvas ref>` or GPU sprite `backgroundPosition` without
 *   triggering React re-renders while moving across the timeline.
 */
export const TimelineHoverOverlay = forwardRef<TimelineHoverHandle, TimelineHoverOverlayProps>(
  ({ trackRef, containerRef, duration }, ref) => {
    const isEnabled = useSettingsStore((s) => s.enableTimelineHoverPreview);
    const mediaSrc = useVideoStore((s) => s.mediaSrc);
    const mediaFilePath = useVideoStore((s) => s.mediaFilePath);
    const previewSprite = useVideoStore((s) => s.previewSprite);

    const cardRef = useRef<HTMLDivElement | null>(null);
    const timeTextRef = useRef<HTMLDivElement | null>(null);
    const spriteRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const engineRef = useRef<LocalMediaPreviewEngine | null>(null);

    const activeBucketRef = useRef<number | null>(null);
    const displayedBucketRef = useRef<number | null>(null);

    const [isVisible, setIsVisible] = useState(false);

    const spriteUrl = previewSprite ? toMediaProtocolUrl(previewSprite.spritePath) : null;

    const drawToCanvas = useCallback((source: HTMLCanvasElement | null) => {
      const target = canvasRef.current;
      if (!target) return;
      const ctx = target.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

      if (source && source.width > 0 && source.height > 0) {
        ctx.drawImage(source, 0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
      }
    }, []);

    // Request sprite generation on-demand if user re-enables timeline preview mid-playback.
    useEffect(() => {
      if (isEnabled && mediaFilePath && !previewSprite && duration > 0) {
        playbackController.requestPreviewSprite(mediaFilePath, duration);
      }
    }, [isEnabled, mediaFilePath, previewSprite, duration]);

    // Preload FFmpeg sprite sheet into browser image cache immediately on arrival.
    useEffect(() => {
      if (!spriteUrl) return;
      const img = new Image();
      img.src = spriteUrl;
    }, [spriteUrl]);

    // Spin up smart fallback engine ONLY when no precomputed FFmpeg sprite sheet is available.
    useEffect(() => {
      activeBucketRef.current = null;
      displayedBucketRef.current = null;
      drawToCanvas(null);

      if (!isEnabled || !mediaSrc || previewSprite) {
        engineRef.current?.dispose();
        engineRef.current = null;
        return;
      }

      const engine = new LocalMediaPreviewEngine(mediaSrc);
      engineRef.current = engine;
      if (duration > 0) {
        engine.startPrewarm(duration);
      }

      const unsubscribeFrame = engine.subscribe((canvas, decodedBucket) => {
        const targetBucket = activeBucketRef.current;
        if (targetBucket === null) return;
        if (shouldReplaceDisplayedFrame(displayedBucketRef.current, decodedBucket, targetBucket)) {
          displayedBucketRef.current = decodedBucket;
          drawToCanvas(canvas);
        }
      });

      const unsubscribeScrub = mediaElementBridge.subscribeScrubbing((scrubbing) => {
        engine.setPaused(scrubbing);
      });

      return () => {
        unsubscribeFrame();
        unsubscribeScrub();
        engine.dispose();
        if (engineRef.current === engine) {
          engineRef.current = null;
        }
      };
    }, [isEnabled, mediaSrc, previewSprite, duration, drawToCanvas]);

    const updateVisualAt = useCallback(
      (targetTime: number, clampedAnchorX: number) => {
        if (cardRef.current) {
          cardRef.current.style.transform = `translate3d(${clampedAnchorX}px, 0, 0) translateX(-50%)`;
        }
        if (timeTextRef.current) {
          timeTextRef.current.textContent = formatTime(targetTime);
        }

        if (isEnabled && previewSprite && spriteRef.current && spriteUrl) {
          const interval =
            previewSprite.intervalSeconds && previewSprite.intervalSeconds > 0
              ? previewSprite.intervalSeconds
              : 5;
          const cols = Math.max(1, previewSprite.columns);
          const maxIdx = Math.max(0, previewSprite.totalTiles - 1);
          const idx = Math.max(0, Math.min(maxIdx, Math.floor(targetTime / interval)));
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const bgX = -(col * PREVIEW_WIDTH);
          const bgY = -(row * PREVIEW_HEIGHT);
          spriteRef.current.style.backgroundPosition = `${bgX}px ${bgY}px`;
        } else if (isEnabled && engineRef.current) {
          const bucket = getPreviewBucketTime(targetTime, duration);
          // Skip redundant frame requests while moving within the same bucket.
          if (bucket !== activeBucketRef.current) {
            activeBucketRef.current = bucket;
            const lookup = engineRef.current.requestFrame(
              targetTime,
              duration,
              displayedBucketRef.current
            );
            if (
              lookup &&
              shouldReplaceDisplayedFrame(displayedBucketRef.current, lookup.bucket, bucket)
            ) {
              displayedBucketRef.current = lookup.bucket;
              drawToCanvas(lookup.frame);
            }
          }
        }

        setIsVisible(true);
      },
      [duration, isEnabled, previewSprite, spriteUrl, drawToCanvas]
    );

    useImperativeHandle(
      ref,
      () => ({
        showAtClientX: (clientX: number) => {
          const track = trackRef.current;
          if (!track || duration <= 0) return;

          const trackRect = track.getBoundingClientRect();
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

          updateVisualAt(targetTime, clampedAnchorX);
        },
        showAtTime: (time: number) => {
          const track = trackRef.current;
          if (!track || duration <= 0) return;

          const trackRect = track.getBoundingClientRect();
          const containerRect = containerRef.current
            ? containerRef.current.getBoundingClientRect()
            : null;

          const clampedTime = Math.max(0, Math.min(duration, time));
          const ratio = clampedTime / duration;
          const syntheticClientX = trackRect.left + ratio * trackRect.width;

          const { clampedAnchorX } = calculateTimelineHoverCoordinates({
            clientX: syntheticClientX,
            trackRect,
            containerRect,
            duration,
            previewWidth: isEnabled ? PREVIEW_WIDTH : 70,
            safeMargin: 12,
          });

          updateVisualAt(clampedTime, clampedAnchorX);
        },
        hide: () => {
          activeBucketRef.current = null;
          setIsVisible(false);
        },
      }),
      [trackRef, containerRef, duration, isEnabled, updateVisualAt]
    );

    const spriteBgWidth = previewSprite ? previewSprite.columns * PREVIEW_WIDTH : 0;

    return (
      <div
        ref={cardRef}
        className={`absolute left-0 bottom-full mb-3 pointer-events-none select-none z-50 flex flex-col items-center transition-opacity duration-100 ${
          isVisible && duration > 0 ? "opacity-100" : "opacity-0"
        }`}
        style={{ willChange: "transform, opacity" }}
      >
        {isEnabled && (
          <div
            className="bg-black rounded-[4px] overflow-hidden relative border border-white/30 shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
            style={{ width: `${PREVIEW_WIDTH}px`, height: `${PREVIEW_HEIGHT}px` }}
          >
            {previewSprite && spriteUrl ? (
              <div
                ref={spriteRef}
                className="w-full h-full bg-black bg-no-repeat"
                style={{
                  backgroundImage: `url("${spriteUrl}")`,
                  backgroundSize: `${spriteBgWidth}px auto`,
                }}
              />
            ) : (
              <canvas
                ref={canvasRef}
                width={PREVIEW_WIDTH}
                height={PREVIEW_HEIGHT}
                className="w-full h-full block bg-black select-none pointer-events-none"
              />
            )}
          </div>
        )}

        <div
          ref={timeTextRef}
          className="mt-1.5 px-2 py-0.5 rounded bg-black/80 backdrop-blur-xs text-white font-mono text-[11px] font-medium tracking-wider shadow-md"
        >
          00:00.00
        </div>
      </div>
    );
  }
);

TimelineHoverOverlay.displayName = "TimelineHoverOverlay";
