import { create } from "zustand";
import type { PreviewSprite } from "../types/bindings";
import {
  clampSpeed,
  stepSpeed,
  toggleNormalSpeed,
  NORMAL_PLAYBACK_SPEED,
} from "../utils/playbackSpeed";
import { mediaElementBridge } from "../services/MediaElementBridge";

interface VideoStore {
  // Ephemeral media session states (per video file)
  mediaSrc: string | null;
  mediaFilePath: string | null;
  initialSeekTime: number | null;
  previewSprite: PreviewSprite | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isBuffering: boolean;

  // Player preferences (preserved across videos)
  volume: number;
  playbackRate: number;
  previousPlaybackRate: number;
  isFullscreen: boolean;

  setMediaSource: (
    src: string | null,
    filePath: string | null,
    initialSeekTime?: number | null
  ) => void;
  consumeInitialSeekTime: () => number | null;
  setPreviewSprite: (sprite: PreviewSprite | null) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  setPreviousPlaybackRate: (rate: number) => void;
  stepPlaybackRate: (delta: number) => void;
  toggleNormalPlaybackRate: () => void;
  seekTo: (time: number) => void;
  setIsFullscreen: (isFullscreen: boolean) => void;
  setIsBuffering: (isBuffering: boolean) => void;
  reset: () => void;
}

export const useVideoStore = create<VideoStore>((set, get) => ({
  mediaSrc: null,
  mediaFilePath: null,
  initialSeekTime: null,
  previewSprite: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  playbackRate: NORMAL_PLAYBACK_SPEED,
  previousPlaybackRate: NORMAL_PLAYBACK_SPEED,
  isFullscreen: false,
  isBuffering: false,

  setMediaSource: (mediaSrc, mediaFilePath, initialSeekTime = null) => {
    const validSeek =
      initialSeekTime !== null && initialSeekTime > 0 ? initialSeekTime : null;

    set({
      mediaSrc,
      mediaFilePath,
      initialSeekTime: validSeek,
      previewSprite: null,
      currentTime: validSeek ?? 0,
      duration: 0,
      isPlaying: false,
      isBuffering: false,
    });
  },
  consumeInitialSeekTime: () => {
    const pending = get().initialSeekTime;
    if (pending !== null) {
      set({ initialSeekTime: null });
    }
    return pending;
  },
  setPreviewSprite: (previewSprite) => set({ previewSprite }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setCurrentTime: (currentTime) => set({ currentTime }),
  setDuration: (duration) => set({ duration }),
  setVolume: (volume) => set({ volume }),
  setPlaybackRate: (playbackRate) => set({ playbackRate: clampSpeed(playbackRate) }),
  setPreviousPlaybackRate: (previousPlaybackRate) =>
    set({ previousPlaybackRate: clampSpeed(previousPlaybackRate) }),
  stepPlaybackRate: (delta) =>
    set((state) => ({ playbackRate: stepSpeed(state.playbackRate, delta) })),
  toggleNormalPlaybackRate: () =>
    set((state) => {
      const { nextRate, nextPreviousRate } = toggleNormalSpeed(
        state.playbackRate,
        state.previousPlaybackRate
      );
      return {
        playbackRate: nextRate,
        previousPlaybackRate: nextPreviousRate,
      };
    }),
  seekTo: (time) => {
    const clamped = Math.max(0, time);
    set({ currentTime: clamped });
    mediaElementBridge.seekImmediate(clamped);
  },
  setIsFullscreen: (isFullscreen) => set({ isFullscreen }),
  setIsBuffering: (isBuffering) => set({ isBuffering }),
  reset: () =>
    set({
      mediaSrc: null,
      mediaFilePath: null,
      initialSeekTime: null,
      previewSprite: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      isFullscreen: false,
      isBuffering: false,
    }),
}));
