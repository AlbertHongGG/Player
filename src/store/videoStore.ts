import { create } from "zustand";
import {
  clampSpeed,
  stepSpeed,
  toggleNormalSpeed,
  NORMAL_PLAYBACK_SPEED,
} from "../utils/playbackSpeed";

export interface SeekRequest {
  readonly id: number;
  readonly time: number;
}

let seekSeq = 0;

interface VideoStore {
  // Ephemeral media session states (per video file)
  mediaSrc: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  seekRequest: SeekRequest | null;
  isBuffering: boolean;

  // Player preferences (preserved across videos)
  volume: number;
  playbackRate: number;
  previousPlaybackRate: number;
  isFullscreen: boolean;

  setMediaSrc: (src: string | null, initialSeekTime?: number | null) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  setPreviousPlaybackRate: (rate: number) => void;
  stepPlaybackRate: (delta: number) => void;
  toggleNormalPlaybackRate: () => void;
  requestSeek: (time: number) => void;
  clearSeekRequest: (id?: number) => void;
  setIsFullscreen: (isFullscreen: boolean) => void;
  setIsBuffering: (isBuffering: boolean) => void;
  reset: () => void;
}

export const useVideoStore = create<VideoStore>((set) => ({
  mediaSrc: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  playbackRate: NORMAL_PLAYBACK_SPEED,
  previousPlaybackRate: NORMAL_PLAYBACK_SPEED,
  seekRequest: null,
  isFullscreen: false,
  isBuffering: false,

  setMediaSrc: (mediaSrc, initialSeekTime = null) => {
    const seekRequest =
      initialSeekTime !== null && initialSeekTime > 0
        ? { id: ++seekSeq, time: initialSeekTime }
        : null;

    set({
      mediaSrc,
      currentTime: initialSeekTime && initialSeekTime > 0 ? initialSeekTime : 0,
      duration: 0,
      isPlaying: false,
      seekRequest,
      isBuffering: mediaSrc !== null,
    });
  },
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
  requestSeek: (time) => set({ seekRequest: { id: ++seekSeq, time: Math.max(0, time) } }),
  clearSeekRequest: (id) =>
    set((state) => {
      if (id !== undefined && state.seekRequest && state.seekRequest.id !== id) {
        return state;
      }
      return { seekRequest: null };
    }),
  setIsFullscreen: (isFullscreen) => set({ isFullscreen }),
  setIsBuffering: (isBuffering) => set({ isBuffering }),
  reset: () =>
    set({
      mediaSrc: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      seekRequest: null,
      isFullscreen: false,
      isBuffering: false,
    }),
}));
