import type { MediaFile, PlaybackSession } from "../../types/bindings";
import type { FolderHistoryRecord, MediaProgressRecord } from "./types";

export const MIN_RECORD_SECONDS = 2;
export const COMPLETION_RATIO = 0.9;
export const REMAINING_THRESHOLD_SECONDS = 30;
export const MAX_HISTORY_ENTRIES = 100;

/**
 * Single authoritative boundary determining whether a session is persisted to history.
 * Only folder sessions are recorded; single-file sessions are ephemeral.
 */
export function isTrackableSession(
  session: PlaybackSession | null | undefined
): session is PlaybackSession & { kind: "folder" } {
  return session?.kind === "folder";
}

/**
 * Pure calculation for single-file playback progress.
 */
export function calculateProgress(
  itemId: string,
  itemTitle: string,
  position: number,
  duration: number,
  updatedAt: number = Date.now()
): MediaProgressRecord {
  const safePos = Math.max(0, Number.isNaN(position) ? 0 : position);
  const safeDur = Math.max(0, Number.isNaN(duration) ? 0 : duration);

  let percentage = 0;
  if (safeDur > 0) {
    const rawPct = Math.round((safePos / safeDur) * 100);
    percentage = safePos > 0 ? Math.max(1, Math.min(100, rawPct)) : 0;
  }

  let isCompleted = false;
  if (safeDur > 0) {
    if (safePos / safeDur >= COMPLETION_RATIO) {
      isCompleted = true;
    } else if (
      safeDur > REMAINING_THRESHOLD_SECONDS &&
      safeDur - safePos <= REMAINING_THRESHOLD_SECONDS
    ) {
      isCompleted = true;
    }
  }

  return {
    itemId,
    itemTitle,
    position: safePos,
    duration: safeDur,
    percentage,
    isCompleted,
    updatedAt,
  };
}

/**
 * Returns valid resume time in seconds, or null if under threshold (< 2s) or completed.
 */
export function getResumeTime(record?: MediaProgressRecord | null): number | null {
  if (!record) return null;
  if (record.position < MIN_RECORD_SECONDS) return null;
  if (record.isCompleted) return null;
  return record.position;
}

/**
 * Pure rule determining which item should start playing when opening a session.
 * Priority: explicitItemId -> last watched item (advances if completed) -> first item.
 */
export function resolveInitialItem(
  items: readonly MediaFile[],
  history?: FolderHistoryRecord | null,
  explicitItemId?: string
): MediaFile | null {
  if (items.length === 0) return null;

  if (explicitItemId) {
    const explicit = items.find((item) => item.id === explicitItemId);
    if (explicit) return explicit;
  }

  if (history?.lastItemId) {
    const matchedIndex = items.findIndex((item) => item.id === history.lastItemId);
    if (matchedIndex !== -1) {
      const matched = items[matchedIndex];
      const progress = history.itemProgressMap[matched.id];
      if (progress?.isCompleted && matchedIndex < items.length - 1) {
        return items[matchedIndex + 1];
      }
      return matched;
    }
  }

  return items[0];
}
