pub mod commands;
pub mod domain;
pub mod fs;
pub mod media;

pub use commands::create_builder;

use media::protocol::handle_media_request;
use media::scope::AuthorizedMediaScope;
use media::thumbnailer::ThumbnailerState;
use tauri::{Manager, RunEvent};

pub fn run() {
    let builder = commands::create_builder();
    let scope = AuthorizedMediaScope::new();
    let protocol_scope = scope.clone();
    let thumbnailer = ThumbnailerState::new();

    let app = tauri::Builder::default()
        .manage(scope)
        .manage(thumbnailer)
        .register_asynchronous_uri_scheme_protocol("media", move |_ctx, request, responder| {
            handle_media_request(protocol_scope.clone(), request, responder);
        })
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(builder.invoke_handler())
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            app_handle.state::<ThumbnailerState>().cancel_active();
        }
    });
}
