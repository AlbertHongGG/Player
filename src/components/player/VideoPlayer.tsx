import React, { useRef, useEffect, useCallback } from "react";
import { Loader2, FolderOpen } from "lucide-react";
import { useVideoStore } from "../../store/videoStore";
import { useSettingsStore } from "../../store/settingsStore";
import { useUiStore } from "../../store/uiStore";
import { useVideoHotkeys } from "../../hooks/useVideoHotkeys";
import { usePlaybackTracker } from "../../hooks/usePlaybackTracker";
import { playbackController } from "../../services/PlaybackController";
import { VideoControls } from "./VideoControls";
import { VideoEmptyState } from "./VideoEmptyState";

export const VideoPlayer: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerWrapperRef = useRef<HTMLDivElement>(null);

  const {
    isCursorHidden,
    isNearBottom,
    isBottomHovered,
    setIsBottomHovered,
    isSidebarOpen,
    isImmersive,
    isDragOver,
  } = useUiStore();

  const {
    mediaSrc,
    isPlaying,
    volume,
    playbackRate,
    seekRequest,
    isFullscreen,
    isBuffering,
    setIsPlaying,
    setCurrentTime,
    setDuration,
    clearSeekRequest,
    setIsBuffering,
  } = useVideoStore();

  const autoPlayNext = useSettingsStore((s) => s.autoPlayNext);

  const isControlsVisible = (!isImmersive && !isFullscreen) || isNearBottom || isBottomHovered;

  useVideoHotkeys({ videoRef, playerWrapperRef });
  const tracker = usePlaybackTracker({ videoRef });

  const applyPendingSeek = useCallback(
    (video: HTMLVideoElement) => {
      const pending = useVideoStore.getState().seekRequest;
      if (!pending || video.readyState < HTMLMediaElement.HAVE_METADATA) return;

      const maxDuration = Number.isFinite(video.duration) ? video.duration : pending.time;
      const clamped = Math.max(0, Math.min(maxDuration, pending.time));
      video.currentTime = clamped;
      setCurrentTime(clamped);
      clearSeekRequest(pending.id);
    },
    [setCurrentTime, clearSeekRequest]
  );

  // Apply seek request immediately if metadata is ready; otherwise deferred to onLoadedMetadata
  useEffect(() => {
    if (videoRef.current && seekRequest !== null) {
      applyPendingSeek(videoRef.current);
    }
  }, [seekRequest, applyPendingSeek]);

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

    setDuration(video.duration);
    video.defaultPlaybackRate = playbackRate;
    video.playbackRate = playbackRate;
    video.volume = volume;
    setIsBuffering(false);

    // Reliably apply resume/initial seek after metadata is available
    applyPendingSeek(video);

    if (isPlaying) {
      video.play().catch(console.warn);
    }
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
              onCanPlay={() => setIsBuffering(false)}
              onPlaying={() => setIsBuffering(false)}
              onWaiting={() => setIsBuffering(true)}
              onEnded={handleVideoEnded}
              onPause={tracker.onPause}
              onSeeked={tracker.onSeeked}
              onClick={togglePlay}
              onDoubleClick={toggleFullscreen}
              preload="auto"
              playsInline
            />

            {isBuffering && (
              <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 z-30 pointer-events-none">
                <Loader2 size={32} className="animate-spin text-[#facc15]" />
                <span className="text-xs font-semibold text-gray-300 tracking-wider uppercase">
                  載入影片中...
                </span>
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

      {/* Drag & Drop Overlay */}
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
