import React, { useRef, useCallback } from "react";
import { useVideoStore } from "../../store/videoStore";
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Volume2,
  VolumeX,
} from "lucide-react";
import * as Slider from "@radix-ui/react-slider";
import { formatTime } from "../../utils/time";
import { formatSpeedDisplay } from "../../utils/playbackSpeed";
import { Tooltip } from "../ui/Tooltip";
import { useTimelineScrub } from "../../hooks/useTimelineScrub";
import { mediaElementBridge } from "../../services/MediaElementBridge";
import {
  TimelineHoverOverlay,
  type TimelineHoverHandle,
} from "./preview/TimelineHoverOverlay";

export const VideoControls: React.FC = () => {
  const {
    isPlaying,
    currentTime,
    duration,
    volume,
    playbackRate,
    setIsPlaying,
    setVolume,
  } = useVideoStore();

  const trackRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hoverRef = useRef<TimelineHoverHandle | null>(null);
  const isPointerOverTrackRef = useRef(false);

  const handleScrubTimeChange = useCallback((time: number) => {
    hoverRef.current?.showAtTime(time);
  }, []);

  const handleScrubEnd = useCallback(() => {
    if (!isPointerOverTrackRef.current) {
      hoverRef.current?.hide();
    }
  }, []);

  const scrub = useTimelineScrub({
    currentTime,
    duration,
    onScrubTimeChange: handleScrubTimeChange,
    onScrubEnd: handleScrubEnd,
  });

  const handlePlayPause = () => setIsPlaying(!isPlaying);
  const handleVolumeChange = (value: number[]) => setVolume(value[0]);

  const skipTime = (amount: number) => {
    const state = useVideoStore.getState();
    const newTime = Math.max(0, Math.min(state.currentTime + amount, state.duration));
    state.seekTo(newTime);
  };

  const handlePointerEnter = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    isPointerOverTrackRef.current = true;
    if (!mediaElementBridge.isScrubbing()) {
      hoverRef.current?.showAtClientX(e.clientX);
    }
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!mediaElementBridge.isScrubbing()) {
      hoverRef.current?.showAtClientX(e.clientX);
    }
  }, []);

  const handlePointerLeave = useCallback(() => {
    isPointerOverTrackRef.current = false;
    if (!mediaElementBridge.isScrubbing()) {
      hoverRef.current?.hide();
    }
  }, []);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey) {
      e.preventDefault();
    }
  };

  return (
    <div
      ref={containerRef}
      className="w-full h-[72px] flex flex-col justify-center bg-[#0a0a0a]/90 backdrop-blur-md border-t border-white/10 shadow-2xl select-none px-6 gap-2"
    >
      {/* Top Row: Progress Bar */}
      <div
        ref={trackRef}
        className="w-full relative flex items-center h-4"
        onWheel={handleWheel}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <TimelineHoverOverlay
          ref={hoverRef}
          trackRef={trackRef}
          containerRef={containerRef}
          duration={duration}
        />

        <Slider.Root
          className="relative flex items-center select-none touch-none w-full h-full group/slider cursor-pointer"
          value={[scrub.displayTime]}
          max={duration || 100}
          step={0.01}
          onValueChange={scrub.onValueChange}
          onValueCommit={scrub.onValueCommit}
        >
          <Slider.Track className="bg-white/10 relative grow h-[3px] rounded-full transition-all duration-300 group-hover/slider:h-[5px] overflow-hidden">
            <Slider.Range className="absolute bg-[#facc15] h-full" />
          </Slider.Track>
          <Slider.Thumb
            className="block w-2.5 h-2.5 bg-[#facc15] shadow-[0_0_8px_rgba(250,204,21,0.5)] rounded-full opacity-0 group-hover/slider:opacity-100 transition-all duration-200 focus:outline-none cursor-pointer scale-50 group-hover/slider:scale-100"
            aria-label="Progress"
          />
        </Slider.Root>
      </div>

      {/* Bottom Row: Controls */}
      <div className="flex items-center justify-between w-full">
        <div className="w-1/3 flex justify-start">
          <div className="text-[11px] font-mono tracking-widest text-white/30 text-center pointer-events-none">
            <span className="text-white/80 font-medium">{formatTime(scrub.displayTime)}</span> /{" "}
            {formatTime(duration)}
          </div>
        </div>

        <div className="w-1/3 flex items-center justify-center gap-3 text-white/40">
          <Tooltip content="-5s (Ctrl+←)">
            <button
              onClick={() => skipTime(-5)}
              className="hover:text-white transition-colors p-1 focus:outline-none"
            >
              <ChevronsLeft size={16} />
            </button>
          </Tooltip>

          <Tooltip content="-1s (←)">
            <button
              onClick={() => skipTime(-1)}
              className="hover:text-white transition-colors p-1 focus:outline-none"
            >
              <ChevronLeft size={16} />
            </button>
          </Tooltip>

          <Tooltip content={isPlaying ? "Pause (Space)" : "Play (Space)"}>
            <button
              onClick={handlePlayPause}
              className="w-8 h-8 text-white/90 hover:text-[#facc15] transition-colors flex items-center justify-center focus:outline-none mx-1"
            >
              {isPlaying ? (
                <Pause size={18} className="fill-current" />
              ) : (
                <Play size={18} className="fill-current ml-0.5" />
              )}
            </button>
          </Tooltip>

          <Tooltip content="+1s (→)">
            <button
              onClick={() => skipTime(1)}
              className="hover:text-white transition-colors p-1 focus:outline-none"
            >
              <ChevronRight size={16} />
            </button>
          </Tooltip>

          <Tooltip content="+5s (Ctrl+→)">
            <button
              onClick={() => skipTime(5)}
              className="hover:text-white transition-colors p-1 focus:outline-none"
            >
              <ChevronsRight size={16} />
            </button>
          </Tooltip>
        </div>

        <div className="w-1/3 flex justify-end items-center gap-3">
          {playbackRate !== 1 && (
            <Tooltip content="Reset / Toggle Normal Speed (S)" position="top">
              <button
                onClick={() => useVideoStore.getState().toggleNormalPlaybackRate()}
                className="text-[10px] font-mono text-[#facc15] bg-[#facc15]/10 hover:bg-[#facc15]/20 px-1.5 py-0.5 rounded cursor-pointer border border-[#facc15]/20 transition-colors"
              >
                {formatSpeedDisplay(playbackRate)}
              </button>
            </Tooltip>
          )}

          <div className="flex items-center gap-2 w-24 group/vol">
            <Tooltip content={volume === 0 ? "Unmute" : "Mute"}>
              <button
                onClick={() => setVolume(volume === 0 ? 1 : 0)}
                className="text-white/40 hover:text-white transition-colors focus:outline-none p-1"
              >
                {volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
            </Tooltip>
            <Slider.Root
              className="relative flex items-center select-none touch-none w-full h-5 cursor-pointer"
              value={[volume]}
              max={1}
              step={0.05}
              onValueChange={handleVolumeChange}
            >
              <Slider.Track className="bg-white/10 relative grow h-[3px] rounded-full overflow-hidden transition-all group-hover/vol:h-[5px]">
                <Slider.Range className="absolute bg-white/60 h-full" />
              </Slider.Track>
              <Slider.Thumb className="block w-2.5 h-2.5 bg-white shadow-md rounded-full opacity-0 scale-50 group-hover/vol:opacity-100 group-hover/vol:scale-100 transition-all duration-200 focus:outline-none" />
            </Slider.Root>
          </div>
        </div>
      </div>
    </div>
  );
};
