import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatTime } from "../../../utils/time";
import { PreviewCanvas } from "./PreviewCanvas";
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from "../../../services/LocalMediaPreviewEngine";

interface TimelinePreviewCardProps {
  isVisible: boolean;
  time: number;
  anchorX: number;
  frame: HTMLCanvasElement | null;
  showThumbnail?: boolean;
}

export const TimelinePreviewCard: React.FC<TimelinePreviewCardProps> = ({
  isVisible,
  time,
  anchorX,
  frame,
  showThumbnail = true,
}) => {
  return (
    <div
      className="absolute bottom-full mb-3 pointer-events-none select-none z-50 flex flex-col items-center"
      style={{
        left: `${anchorX}px`,
        transform: "translateX(-50%)",
      }}
    >
      <AnimatePresence>
        {isVisible && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            className="flex flex-col items-center"
          >
            {showThumbnail ? (
              <>
                <div
                  className="bg-black rounded-[4px] overflow-hidden relative border border-white/30 shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
                  style={{ width: `${PREVIEW_WIDTH}px`, height: `${PREVIEW_HEIGHT}px` }}
                >
                  <PreviewCanvas
                    frame={frame}
                    width={PREVIEW_WIDTH}
                    height={PREVIEW_HEIGHT}
                  />
                </div>
                <div className="mt-1.5 px-2 py-0.5 rounded bg-black/75 backdrop-blur-xs text-white font-mono text-[11px] font-medium tracking-wider shadow-md">
                  {formatTime(time)}
                </div>
              </>
            ) : (
              <div className="px-2.5 py-1 rounded bg-black/85 backdrop-blur-xs text-white font-mono text-[11px] font-medium tracking-wider border border-white/20 shadow-md">
                {formatTime(time)}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
