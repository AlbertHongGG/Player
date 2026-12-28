use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

use crate::domain::errors::MediaError;
use crate::domain::media::PlaybackSession;
use crate::fs::scanner;
use crate::media::scope::AuthorizedMediaScope;
use crate::media::thumbnailer::{PreviewSprite, ThumbnailerState};

fn apply_session_scope(scope: &AuthorizedMediaScope, session: &PlaybackSession) {
    let files = session.items.iter().map(|item| PathBuf::from(&item.file_path));
    scope.replace_session_files(files);
}

#[tauri::command]
#[specta::specta]
pub async fn open_file(
    scope: State<'_, AuthorizedMediaScope>,
    thumbnailer: State<'_, ThumbnailerState>,
    path: String,
) -> Result<PlaybackSession, MediaError> {
    thumbnailer.cancel_active();
    let session = tauri::async_runtime::spawn_blocking(move || {
        scanner::inspect_single_file(Path::new(&path))
    })
    .await
    .map_err(|e| MediaError::IoError(e.to_string()))??;
    apply_session_scope(&scope, &session);
    Ok(session)
}

#[tauri::command]
#[specta::specta]
pub async fn open_folder(
    scope: State<'_, AuthorizedMediaScope>,
    thumbnailer: State<'_, ThumbnailerState>,
    path: String,
) -> Result<PlaybackSession, MediaError> {
    thumbnailer.cancel_active();
    let session = tauri::async_runtime::spawn_blocking(move || {
        scanner::scan_folder(Path::new(&path))
    })
    .await
    .map_err(|e| MediaError::IoError(e.to_string()))??;
    apply_session_scope(&scope, &session);
    Ok(session)
}

#[tauri::command]
#[specta::specta]
pub async fn open_path(
    scope: State<'_, AuthorizedMediaScope>,
    thumbnailer: State<'_, ThumbnailerState>,
    path: String,
) -> Result<PlaybackSession, MediaError> {
    thumbnailer.cancel_active();
    let session = tauri::async_runtime::spawn_blocking(move || {
        scanner::scan_any_path(Path::new(&path))
    })
    .await
    .map_err(|e| MediaError::IoError(e.to_string()))??;
    apply_session_scope(&scope, &session);
    Ok(session)
}

#[tauri::command]
#[specta::specta]
pub async fn generate_preview_sprite(
    app: AppHandle,
    scope: State<'_, AuthorizedMediaScope>,
    thumbnailer: State<'_, ThumbnailerState>,
    file_path: String,
    duration: f64,
) -> Result<Option<PreviewSprite>, MediaError> {
    let target = Path::new(&file_path);
    if !scope.is_allowed(target) {
        return Err(MediaError::PermissionError(file_path));
    }

    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| MediaError::IoError(e.to_string()))?
        .join("thumbnails");
    scope.set_cache_dir(&cache_dir);

    let thumb_state = thumbnailer.inner().clone();
    let video_path = target.to_path_buf();

    tauri::async_runtime::spawn_blocking(move || {
        thumb_state.generate_sprite(&video_path, &cache_dir, duration)
    })
    .await
    .map_err(|e| MediaError::IoError(e.to_string()))?
    .map_err(MediaError::IoError)
}
