pub mod commands;
pub mod domain;
pub mod fs;

pub use commands::create_builder;

pub fn run() {
    let builder = commands::create_builder();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(builder.invoke_handler())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
