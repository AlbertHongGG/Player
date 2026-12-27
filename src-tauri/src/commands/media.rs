use std::path::Path;
use tauri::{AppHandle, Manager};

use crate::domain::errors::MediaError;
use crate::domain::media::{PlaybackSession, PlaybackSourceKind};
use crate::fs::scanner;

/// Grants Tauri's asset protocol minimal read access solely to the validated session target.
fn grant_session_scope(app: &AppHandle, session: &PlaybackSession) -> Result<(), MediaError> {
    let scope = app.asset_protocol_scope();
    match session.kind {
        PlaybackSourceKind::SingleFile => {
            scope
                .allow_file(&session.root_path)
                .map_err(|e| MediaError::PermissionError(e.to_string()))?;
        }
        PlaybackSourceKind::Folder => {
            scope
                .allow_directory(&session.root_path, false)
                .map_err(|e| MediaError::PermissionError(e.to_string()))?;
        }
    }
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn open_file(app: AppHandle, path: String) -> Result<PlaybackSession, MediaError> {
    let session = scanner::inspect_single_file(Path::new(&path))?;
    grant_session_scope(&app, &session)?;
    Ok(session)
}

#[tauri::command]
#[specta::specta]
pub fn open_folder(app: AppHandle, path: String) -> Result<PlaybackSession, MediaError> {
    let session = scanner::scan_folder(Path::new(&path))?;
    grant_session_scope(&app, &session)?;
    Ok(session)
}

#[tauri::command]
#[specta::specta]
pub fn open_path(app: AppHandle, path: String) -> Result<PlaybackSession, MediaError> {
    let session = scanner::scan_any_path(Path::new(&path))?;
    grant_session_scope(&app, &session)?;
    Ok(session)
}
