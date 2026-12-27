import React, { useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import { useSettingsStore } from "../../../store/settingsStore";
import { useVideoStore } from "../../../store/videoStore";
import { mediaElementBridge } from "../../../services/MediaElementBridge";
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
import { formatTime } from "../../../utils/time";
import { PreviewCanvas } from "./PreviewCanvas";

export interface TimelineHoverHandle {
  showAt: (clientX: number) => void;
  hide: () => void;
}

interface TimelineHoverOverlayProps {
  trackRef: React.RefObject<HTMLDivElement | null>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  duration: number;
}

/**
 * Isolated leaf component for timeline hover previews.
 * Moves via direct DOM transform (`translate3d`) and updates only its own timestamp text
 * so `VideoControls` and all playback buttons perform ZERO re-renders while hovering.
 */
export const TimelineHoverOverlay = forwardRef<TimelineHoverHandle, TimelineHoverOverlayProps>(
  ({ trackRef, containerRef, duration }, ref) => {
    const isEnabled = useSettingsStore((s) => s.enableTimelineHoverPreview);
    const mediaSrc = useVideoStore((s) => s.mediaSrc);
    const previewSprite = useVideoStore((s) => s.previewSprite);

    const cardRef = useRef<HTMLDivElement | null>(null);
    const timeTextRef = useRef<HTMLDivElement | null>(null);
    const spriteRef = useRef<HTMLDivElement | null>(null);
    const engineRef = useRef<LocalMediaPreviewEngine | null>(null);
    const activeBucketRef = useRef<number | null>(null);

    const [isVisible, setIsVisible] = useState(false);
    const [fallbackFrame, setFallbackFrame] = useState<HTMLCanvasElement | null>(null);

    const spriteUrl = previewSprite ? toMediaProtocolUrl(previewSprite.spritePath) : null;

    // Spin up smart fallback engine ONLY when no precomputed FFmpeg sprite sheet is available.
    useEffect(() => {
      if (!isEnabled || !mediaSrc || previewSprite) {
        engineRef.current?.dispose();
        engineRef.current = null;
        setFallbackFrame(null);
        return;
      }

      const engine = new LocalMediaPreviewEngine(mediaSrc);
      engineRef.current = engine;
      if (duration > 0) {
        engine.startPrewarm(duration);
      }

      const unsubscribeFrame = engine.subscribe((canvas, bucketTime) => {
        if (
          activeBucketRef.current === null ||
          Math.abs(bucketTime - activeBucketRef.current) <= 5
        ) {
          setFallbackFrame(canvas);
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
        setFallbackFrame(null);
      };
    }, [isEnabled, mediaSrc, previewSprite, duration]);

    useImperativeHandle(
      ref,
      () => ({
        showAt: (clientX: number) => {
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
            activeBucketRef.current = getPreviewBucketTime(targetTime, duration);
            const frame = engineRef.current.requestFrame(targetTime, duration);
            if (frame) {
              setFallbackFrame(frame);
            }
          }

          setIsVisible(true);
        },
        hide: () => {
          activeBucketRef.current = null;
          setIsVisible(false);
        },
      }),
      [trackRef, containerRef, duration, isEnabled, previewSprite, spriteUrl]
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
              <PreviewCanvas
                frame={fallbackFrame}
                width={PREVIEW_WIDTH}
                height={PREVIEW_HEIGHT}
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
