use tauri::AppHandle;

use crate::window::manager;

#[tauri::command]
#[specta::specta]
pub async fn open_settings_window(app: AppHandle) -> Result<(), String> {
    manager::open_or_focus_settings(&app)
}
