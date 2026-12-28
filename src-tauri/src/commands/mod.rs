pub mod media;
pub mod window;

pub fn create_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new().commands(tauri_specta::collect_commands![
        media::open_file,
        media::open_folder,
        media::open_path,
        media::generate_preview_sprite,
        window::open_settings_window,
    ])
}
