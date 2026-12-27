import { describe, expect, it } from "vitest";
import {
  calculateTimelineHoverCoordinates,
  computeContainRect,
  getPreviewBucketTime,
  getPreviewInterval,
} from "./timelineGeometry";

describe("timelineGeometry", () => {
  it("clamps hover anchor within container bounds", () => {
    const leftEdge = calculateTimelineHoverCoordinates({
      clientX: 0,
      trackRect: { left: 20, width: 400 },
      containerRect: { left: 0, right: 440 },
      duration: 100,
      previewWidth: 160,
      safeMargin: 12,
    });
    expect(leftEdge.targetTime).toBe(0);
    expect(leftEdge.clampedAnchorX).toBe(72); // (0 - 20) + 80 + 12

    const middle = calculateTimelineHoverCoordinates({
      clientX: 220,
      trackRect: { left: 20, width: 400 },
      containerRect: { left: 0, right: 440 },
      duration: 100,
      previewWidth: 160,
      safeMargin: 12,
    });
    expect(middle.targetTime).toBe(50);
    expect(middle.clampedAnchorX).toBe(200);
  });

  it("picks adaptive bucket intervals by duration", () => {
    expect(getPreviewInterval(120)).toBe(1);
    expect(getPreviewInterval(900)).toBe(2);
    expect(getPreviewInterval(3600)).toBe(5);
    expect(getPreviewBucketTime(123.7, 900)).toBe(122);
    expect(getPreviewBucketTime(123.7, 3600)).toBe(120);
  });

  it("computes letterboxed contain rectangles without distortion", () => {
    // Portrait video into 160x90 frame
    const portrait = computeContainRect(900, 1600, 160, 90);
    expect(portrait.height).toBe(90);
    expect(portrait.width).toBeCloseTo(50.625);
    expect(portrait.x).toBeCloseTo((160 - 50.625) / 2);

    // Ultrawide video into 160x90 frame
    const wide = computeContainRect(2560, 1080, 160, 90);
    expect(wide.width).toBe(160);
    expect(wide.height).toBeCloseTo(67.5);
    expect(wide.y).toBeCloseTo((90 - 67.5) / 2);
  });
});
