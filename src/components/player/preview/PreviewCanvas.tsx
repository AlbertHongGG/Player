import React, { useEffect, useRef } from "react";
import { PREVIEW_HEIGHT, PREVIEW_WIDTH } from "../../../services/LocalMediaPreviewEngine";

interface PreviewCanvasProps {
  frame: HTMLCanvasElement | null;
  width?: number;
  height?: number;
}

export const PreviewCanvas: React.FC<PreviewCanvasProps> = ({
  frame,
  width = PREVIEW_WIDTH,
  height = PREVIEW_HEIGHT,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const target = canvasRef.current;
    if (!target) return;
    const ctx = target.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);

    if (frame && frame.width > 0 && frame.height > 0) {
      ctx.drawImage(frame, 0, 0, width, height);
    }
  }, [frame, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="w-full h-full block bg-black select-none pointer-events-none"
    />
  );
};
