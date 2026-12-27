import React, { useRef, useEffect } from "react";
import { Loader2, FolderOpen } from "lucide-react";
import { useVideoStore } from "../../store/videoStore";
import { useSettingsStore } from "../../store/settingsStore";
import { useUiStore } from "../../store/uiStore";
import { useNotifyStore } from "../../store/notifyStore";
import { useVideoHotkeys } from "../../hooks/useVideoHotkeys";
import { usePlaybackTracker } from "../../hooks/usePlaybackTracker";
import { playbackController } from "../../services/PlaybackController";
import { mediaElementBridge, type MediaElementHandle } from "../../services/MediaElementBridge";
import { VideoControls } from "./VideoControls";
import { VideoEmptyState } from "./VideoEmptyState";

const BUFFERING_OVERLAY_DELAY_MS = 400;

export const VideoPlayer: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerWrapperRef = useRef<HTMLDivElement>(null);
  const bufferingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isCursorHidden = useUiStore((s) => s.isCursorHidden);
  const isNearBottom = useUiStore((s) => s.isNearBottom);
  const isBottomHovered = useUiStore((s) => s.isBottomHovered);
  const setIsBottomHovered = useUiStore((s) => s.setIsBottomHovered);
  const isSidebarOpen = useUiStore((s) => s.isSidebarOpen);
  const isImmersive = useUiStore((s) => s.isImmersive);
  const isDragOver = useUiStore((s) => s.isDragOver);

  const mediaSrc = useVideoStore((s) => s.mediaSrc);
  const isPlaying = useVideoStore((s) => s.isPlaying);
  const volume = useVideoStore((s) => s.volume);
  const playbackRate = useVideoStore((s) => s.playbackRate);
  const isFullscreen = useVideoStore((s) => s.isFullscreen);
  const isBuffering = useVideoStore((s) => s.isBuffering);
  const setIsPlaying = useVideoStore((s) => s.setIsPlaying);
  const setDuration = useVideoStore((s) => s.setDuration);
  const setIsBuffering = useVideoStore((s) => s.setIsBuffering);

  const autoPlayNext = useSettingsStore((s) => s.autoPlayNext);
  const isControlsVisible = (!isImmersive && !isFullscreen) || isNearBottom || isBottomHovered;

  useVideoHotkeys({ videoRef, playerWrapperRef });
  const tracker = usePlaybackTracker({ videoRef });

  const clearBufferingIndicator = () => {
    if (bufferingTimerRef.current !== null) {
      clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
    setIsBuffering(false);
  };

  const scheduleBufferingIndicator = () => {
    if (bufferingTimerRef.current !== null) return;
    bufferingTimerRef.current = setTimeout(() => {
      bufferingTimerRef.current = null;
      setIsBuffering(true);
    }, BUFFERING_OVERLAY_DELAY_MS);
  };

  // Register direct DOM bridge so controllers and scrubbers avoid Zustand/React round-trips.
  useEffect(() => {
    const handle: MediaElementHandle = {
      getSnapshot: () => {
        const video = videoRef.current;
        if (!video) return null;
        return {
          mediaSrc: video.getAttribute("src") || video.currentSrc || "",
          currentTime: video.currentTime,
          duration: video.duration,
          readyState: video.readyState,
          paused: video.paused,
        };
      },
      seekImmediate: (time: number) => {
        const video = videoRef.current;
        if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
        const maxDuration = Number.isFinite(video.duration) ? video.duration : time;
        video.currentTime = Math.max(0, Math.min(maxDuration, time));
      },
      isSeeking: () => {
        return videoRef.current ? videoRef.current.seeking : false;
      },
      pauseForScrub: () => {
        const video = videoRef.current;
        if (!video) return false;
        const wasPlaying = !video.paused;
        if (wasPlaying) {
          video.pause();
        }
        return wasPlaying;
      },
      resumeAfterScrub: () => {
        const video = videoRef.current;
        if (video && useVideoStore.getState().isPlaying) {
          video.play().catch(console.warn);
        }
      },
    };

    mediaElementBridge.attach(handle);
    return () => {
      mediaElementBridge.detach(handle);
      if (bufferingTimerRef.current !== null) {
        clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = null;
      }
    };
  }, []);

  // Sync play/pause
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mediaSrc) return;
    if (isPlaying) {
      video.play().catch((err) => {
        console.warn("Play prevented:", err);
        setIsPlaying(false);
      });
    } else {
      video.pause();
    }
  }, [isPlaying, mediaSrc, setIsPlaying]);

  // Sync volume
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
    }
  }, [volume, mediaSrc]);

  // Sync playback rate
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.defaultPlaybackRate = playbackRate;
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, mediaSrc]);

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;

    const duration = video.duration;
    setDuration(duration);
    video.defaultPlaybackRate = playbackRate;
    video.playbackRate = playbackRate;
    video.volume = volume;
    clearBufferingIndicator();

    const pendingResume = useVideoStore.getState().consumeInitialSeekTime();
    if (pendingResume !== null && Number.isFinite(duration) && duration > 0) {
      const clamped = Math.max(0, Math.min(duration, pendingResume));
      video.currentTime = clamped;
      useVideoStore.getState().setCurrentTime(clamped);
    }

    const filePath = useVideoStore.getState().mediaFilePath;
    if (filePath && Number.isFinite(duration) && duration > 0) {
      playbackController.requestPreviewSprite(filePath, duration);
    }

    if (isPlaying) {
      video.play().catch(console.warn);
    }
  };

  const handleVideoError = () => {
    clearBufferingIndicator();
    setIsPlaying(false);
    useNotifyStore
      .getState()
      .show("無法解碼此影片檔案（可能包含瀏覽器不支援的編碼格式或檔案已損毀）", "error");
  };

  const handleVideoEnded = () => {
    setIsPlaying(false);
    tracker.onEnded();

    if (autoPlayNext) {
      playbackController.playNextItem();
    }
  };

  const togglePlay = () => setIsPlaying(!isPlaying);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      playerWrapperRef.current?.requestFullscreen().catch(console.error);
    } else {
      document.exitFullscreen().catch(console.error);
    }
  };

  return (
    <div
      ref={playerWrapperRef}
      className={
        isFullscreen
          ? `fixed inset-0 z-[9999] bg-[#0a0a0a] flex flex-col overflow-hidden select-none relative ${
              isCursorHidden ? "cursor-none" : ""
            }`
          : `w-full h-full flex flex-col bg-[#0a0a0a] overflow-hidden select-none relative ${
              isCursorHidden ? "cursor-none" : ""
            }`
      }
    >
      {mediaSrc ? (
        <>
          <div className="flex-1 min-h-0 relative w-full flex flex-col bg-black items-center justify-center">
            <video
              ref={videoRef}
              src={mediaSrc}
              className="w-full h-full object-contain cursor-pointer"
              onTimeUpdate={tracker.onTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              onCanPlay={clearBufferingIndicator}
              onPlaying={clearBufferingIndicator}
              onSeeked={() => {
                clearBufferingIndicator();
                mediaElementBridge.notifySeeked();
                if (!mediaElementBridge.isScrubbing()) {
                  tracker.onSeeked();
                }
              }}
              onWaiting={scheduleBufferingIndicator}
              onError={handleVideoError}
              onEnded={handleVideoEnded}
              onPause={() => {
                if (!mediaElementBridge.isScrubbing()) {
                  tracker.onPause();
                }
              }}
              onClick={togglePlay}
              onDoubleClick={toggleFullscreen}
              preload="auto"
              playsInline
            />

            {isBuffering && (
              <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-2 z-30 pointer-events-none">
                <Loader2 size={28} className="animate-spin text-[#facc15]" />
              </div>
            )}
          </div>

          {isFullscreen || isImmersive ? (
            <div
              className={`absolute bottom-0 left-0 z-40 transition-transform duration-300 ease-out ${
                isSidebarOpen && isImmersive ? "right-[340px]" : "w-full"
              } ${
                isControlsVisible
                  ? "translate-y-0 opacity-100 pointer-events-auto"
                  : "translate-y-full opacity-0 pointer-events-none"
              }`}
              onMouseEnter={() => setIsBottomHovered(true)}
              onMouseLeave={() => setIsBottomHovered(false)}
            >
              <VideoControls />
            </div>
          ) : (
            <div className="shrink-0 z-30 bg-black">
              <VideoControls />
            </div>
          )}
        </>
      ) : (
        <VideoEmptyState />
      )}

      {isDragOver && (
        <div className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm border-2 border-dashed border-[#facc15]/80 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="w-16 h-16 rounded-2xl bg-[#facc15]/15 border border-[#facc15]/40 flex items-center justify-center text-[#facc15]">
            <FolderOpen size={30} />
          </div>
          <p className="text-base font-bold text-white tracking-wide">
            放開以開啟影片或資料夾
          </p>
          <p className="text-xs text-gray-400">
            支援拖曳單一影片檔或整個資料夾
          </p>
        </div>
      )}
    </div>
  );
};
