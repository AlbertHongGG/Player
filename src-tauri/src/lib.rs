pub mod commands;
pub mod domain;
pub mod fs;
pub mod media;
pub mod window;

pub use commands::create_builder;

use media::protocol::handle_media_request;
use media::scope::AuthorizedMediaScope;
use media::thumbnailer::ThumbnailerState;
use tauri::{Manager, RunEvent, WindowEvent};
use window::manager::{close_auxiliary_windows, create_main_window, MAIN_WINDOW_LABEL};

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
        .setup(|app| {
            create_main_window(app.handle())
                .map_err(|e| Box::new(std::io::Error::new(std::io::ErrorKind::Other, e)))?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == MAIN_WINDOW_LABEL {
                if let WindowEvent::Destroyed = event {
                    close_auxiliary_windows(window.app_handle());
                    window
                        .app_handle()
                        .state::<ThumbnailerState>()
                        .cancel_active();
                }
            }
        })
        .invoke_handler(builder.invoke_handler())
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            app_handle.state::<ThumbnailerState>().cancel_active();
        }
    });
}
