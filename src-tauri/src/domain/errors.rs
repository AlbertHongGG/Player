use serde::Serialize;
use specta::Type;
use thiserror::Error;

#[derive(Error, Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum MediaError {
    #[error("Path not found: {0}")]
    PathNotFound(String),
    #[error("Expected a file, got a different path type: {0}")]
    NotAFile(String),
    #[error("Expected a directory, got a different path type: {0}")]
    NotADirectory(String),
    #[error("Unsupported video format: {0}")]
    UnsupportedFormat(String),
    #[error("No supported video files found in folder: {0}")]
    EmptyFolder(String),
    #[error("Failed to grant media access permission: {0}")]
    PermissionError(String),
    #[error("Filesystem error: {0}")]
    IoError(String),
}
