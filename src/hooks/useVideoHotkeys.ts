import { useEffect, useRef } from "react";
import { useVideoStore } from "../store/videoStore";

interface UseVideoHotkeysProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  playerWrapperRef: React.RefObject<HTMLDivElement | null>;
}

export function useVideoHotkeys({ videoRef, playerWrapperRef }: UseVideoHotkeysProps) {
  const scrubTargetTime = useRef<number | null>(null);
  const scrubAnimationFrame = useRef<number | null>(null);
  const lastSyncTime = useRef(0);

  useEffect(() => {
    const handleFullscreenChange = () => {
      useVideoStore.getState().setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (!document.fullscreenElement) {
          playerWrapperRef.current?.requestFullscreen().catch(console.error);
        } else {
          document.exitFullscreen().catch(console.error);
        }
        return;
      }

      if (e.key === "Escape" && document.fullscreenElement) {
        e.preventDefault();
        document.exitFullscreen().catch(console.error);
        return;
      }

      const video = videoRef.current;
      if (!video) return;

      const state = useVideoStore.getState();
      const hasModifier = e.ctrlKey || e.metaKey || e.altKey;

      if (e.code === "Space" && !hasModifier) {
        e.preventDefault();
        state.setIsPlaying(!state.isPlaying);
        return;
      }

      if (e.key === "ArrowLeft" && !e.altKey) {
        e.preventDefault();
        const step = e.ctrlKey || e.metaKey ? 5 : 1;
        state.seekTo(Math.max(0, video.currentTime - step));
        return;
      }

      if (e.key === "ArrowRight" && !e.altKey) {
        e.preventDefault();
        const step = e.ctrlKey || e.metaKey ? 5 : 1;
        const maxDuration = state.duration || video.duration || 0;
        state.seekTo(Math.min(maxDuration, video.currentTime + step));
        return;
      }

      if (hasModifier) return;

      if (e.key === "a" || e.key === "A") {
        state.stepPlaybackRate(-0.1);
        return;
      }

      if (e.key === "d" || e.key === "D") {
        state.stepPlaybackRate(0.1);
        return;
      }

      if ((e.key === "s" || e.key === "S") && !e.repeat) {
        state.toggleNormalPlaybackRate();
        return;
      }

      // Frame-by-frame scrubbing (1/30s)
      if (e.key === "," || e.key === "<" || e.key === "." || e.key === ">") {
        if (state.isPlaying) {
          state.setIsPlaying(false);
        }

        if (scrubTargetTime.current === null) {
          scrubTargetTime.current = video.currentTime;
        }

        if (e.key === "," || e.key === "<") {
          scrubTargetTime.current = Math.max(0, scrubTargetTime.current - 1 / 30);
        } else {
          scrubTargetTime.current = Math.min(
            video.duration || state.duration || 0,
            scrubTargetTime.current + 1 / 30
          );
        }

        if (scrubAnimationFrame.current === null) {
          scrubAnimationFrame.current = requestAnimationFrame(() => {
            if (videoRef.current && scrubTargetTime.current !== null) {
              const target = scrubTargetTime.current;
              videoRef.current.currentTime = target;

              const now = performance.now();
              if (now - lastSyncTime.current > 100) {
                useVideoStore.getState().setCurrentTime(target);
                lastSyncTime.current = now;
              }
            }
            scrubAnimationFrame.current = null;
          });
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "," || e.key === "<" || e.key === "." || e.key === ">") {
        scrubTargetTime.current = null;
        if (scrubAnimationFrame.current !== null) {
          cancelAnimationFrame(scrubAnimationFrame.current);
          scrubAnimationFrame.current = null;
        }
        if (videoRef.current) {
          useVideoStore.getState().setCurrentTime(videoRef.current.currentTime);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [videoRef, playerWrapperRef]);
}
