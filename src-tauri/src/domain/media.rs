use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackSourceKind {
    SingleFile,
    Folder,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MediaFile {
    /// Stable identifier within its session (relative file name for folders, file name for single files).
    pub id: String,
    /// Display title without file extension.
    pub title: String,
    /// Full file name including extension.
    pub file_name: String,
    /// Normalized absolute file path on the local filesystem.
    pub file_path: String,
    /// Lowercase file extension without leading dot (e.g. "mp4").
    pub extension: String,
    /// File size in bytes (represented as f64 for safe JSON/TypeScript number interop up to 9 PB).
    pub file_size: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackSession {
    pub kind: PlaybackSourceKind,
    /// Normalized absolute path of the file (SingleFile) or directory (Folder).
    pub root_path: String,
    /// Display title (file stem for SingleFile, directory name for Folder).
    pub title: String,
    /// Naturally sorted playable media files.
    pub items: Vec<MediaFile>,
}
