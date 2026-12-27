export const SUPPORTED_VIDEO_EXTENSIONS = [
  "mp4",
  "m4v",
  "webm",
  "mov",
  "mkv",
  "ogv",
  "ogg",
] as const;

export type {
  MediaError,
  MediaFile,
  PlaybackSession,
  PlaybackSourceKind,
} from "../../types/bindings";
