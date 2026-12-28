use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const MAIN_WINDOW_LABEL: &str = "main";
pub const SETTINGS_WINDOW_LABEL: &str = "settings";

/// Shared WebView2 browser arguments for ALL windows.
/// Keeping these identical prevents Windows WebView2 `ERROR_INVALID_STATE` when
/// spawning secondary windows against the same User Data Folder.
#[cfg(windows)]
const WEBVIEW_BROWSER_ARGS: &str =
    "--disable-features=AudioServiceOutOfProcess,AudioServiceSandbox";

fn apply_shared_webview_args<'a, R: tauri::Runtime, M: Manager<R>>(
    builder: WebviewWindowBuilder<'a, R, M>,
) -> WebviewWindowBuilder<'a, R, M> {
    #[cfg(windows)]
    {
        builder.additional_browser_args(WEBVIEW_BROWSER_ARGS)
    }
    #[cfg(not(windows))]
    {
        builder
    }
}

pub fn create_main_window(app: &AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let builder = WebviewWindowBuilder::new(
        app,
        MAIN_WINDOW_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title("Player")
    .inner_size(1200.0, 800.0)
    .min_inner_size(640.0, 400.0)
    .decorations(false)
    .transparent(true)
    .resizable(true)
    .center();

    apply_shared_webview_args(builder)
        .build()
        .map_err(|e| format!("Failed to create main window: {}", e))?;

    Ok(())
}

pub fn open_or_focus_settings(app: &AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window(SETTINGS_WINDOW_LABEL) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let builder = WebviewWindowBuilder::new(
        app,
        SETTINGS_WINDOW_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title("Settings")
    .inner_size(600.0, 700.0)
    .min_inner_size(350.0, 500.0)
    .decorations(false)
    .transparent(true)
    .resizable(true)
    .center();

    apply_shared_webview_args(builder)
        .build()
        .map_err(|e| format!("Failed to create settings window: {}", e))?;

    Ok(())
}

pub fn close_auxiliary_windows(app: &AppHandle) {
    if let Some(settings) = app.get_webview_window(SETTINGS_WINDOW_LABEL) {
        let _ = settings.destroy();
    }
}
