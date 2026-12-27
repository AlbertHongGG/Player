import { describe, expect, it } from "vitest";
import {
  findBestPlaceholderBucket,
  shouldReplaceDisplayedFrame,
} from "./previewSelection";

describe("previewSelection", () => {
  it("always accepts exact target hit or initial frame", () => {
    expect(shouldReplaceDisplayedFrame(null, 10, 14)).toBe(true);
    expect(shouldReplaceDisplayedFrame(12, 14, 14)).toBe(true);
  });

  it("rejects stale or farther frames to prevent backward flicker", () => {
    // Currently displaying 12s while cursor is at 14s (dist = 2).
    // A late-arriving 10s frame (dist = 4) must NOT overwrite 12s!
    expect(shouldReplaceDisplayedFrame(12, 10, 14)).toBe(false);
    // Equidistant 16s (dist = 2) should NOT cause flip-flopping either.
    expect(shouldReplaceDisplayedFrame(12, 16, 14)).toBe(false);
    // Closer 13s frame (dist = 1) IS accepted.
    expect(shouldReplaceDisplayedFrame(12, 13, 14)).toBe(true);
  });

  it("holds current displayed frame on miss unless a strictly closer cached frame exists", () => {
    const cached = [0, 10, 60];
    // Currently showing 10s, cursor moved to 12s -> no cached frame is strictly closer than 10s.
    expect(findBestPlaceholderBucket(cached, 10, 12)).toBeNull();
    // Currently showing 0s, cursor moved to 12s -> 10s is strictly closer than 0s.
    expect(findBestPlaceholderBucket(cached, 0, 12)).toBe(10);
    // Nothing displayed yet -> pick closest cached frame (10s).
    expect(findBestPlaceholderBucket(cached, null, 12)).toBe(10);
  });
});
