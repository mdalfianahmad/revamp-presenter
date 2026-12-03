//! Commands for the config file, the log and the log folder (US-002, US-003).
//! Thin: the logic is in `core::config_store` and `core::log`. All four commands are granted
//! to the host window only (capabilities/host.json) and refused here for any other window.

use presenter_core::config_store::{ConfigStore, LoadOutcome, SaveError};
use presenter_core::log::Logger;
use presenter_core::windows::HOST_LABEL;
use serde_json::{json, Value};
use tauri::{Manager, Runtime, State, Webview};

fn host_only<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    if webview.label() == HOST_LABEL && webview.window().label() == HOST_LABEL {
        Ok(())
    } else {
        Err("DENIED: only the host window may use this command".into())
    }
}

/// Folder for `config.json`, and folder for the log, resolved once at startup.
pub fn register<R: Runtime>(app: &tauri::App<R>) -> Result<(), Box<dyn std::error::Error>> {
    let config_dir = app.path().app_config_dir()?;
    let log_dir = app.path().app_log_dir()?;
    app.manage(ConfigStore::new(config_dir));
    app.manage(Logger::new(log_dir));
    Ok(())
}

#[tauri::command]
pub fn config_load<R: Runtime>(webview: Webview<R>, store: State<'_, ConfigStore>) -> Result<Value, String> {
    host_only(&webview)?;
    match store.load().map_err(|e| format!("CONFIG-IO: {e}"))? {
        LoadOutcome::Missing => Ok(json!({ "status": "missing" })),
        LoadOutcome::Text(text) => Ok(json!({ "status": "text", "text": text })),
        LoadOutcome::Corrupt { renamed_to } => Ok(json!({ "status": "corrupt", "renamedTo": renamed_to })),
    }
}

/// `known_version` is the newest `configVersion` this app understands; a file on disk above it
/// is never overwritten (US-002-AC6).
#[tauri::command]
pub fn config_save<R: Runtime>(
    webview: Webview<R>,
    store: State<'_, ConfigStore>,
    text: String,
    known_version: i64,
) -> Result<(), String> {
    host_only(&webview)?;
    store.save(&text, known_version).map_err(|e| match e {
        SaveError::Newer { .. } => format!("CONFIG-NEWER: {e}"),
        other => format!("CONFIG-SAVE: {other}"),
    })
}

#[tauri::command]
pub fn log_append<R: Runtime>(webview: Webview<R>, logger: State<'_, Logger>, line: String) -> Result<(), String> {
    host_only(&webview)?;
    logger.append(&line).map_err(|e| format!("LOG-WRITE: {e}"))
}

#[tauri::command]
pub fn log_open_folder<R: Runtime>(webview: Webview<R>, logger: State<'_, Logger>) -> Result<(), String> {
    host_only(&webview)?;
    std::fs::create_dir_all(logger.dir()).map_err(|e| format!("LOG-OPEN: {e}"))?;
    crate::open_folder::open_in_file_manager(logger.dir()).map_err(|e| format!("LOG-OPEN: {e}"))
}

#[cfg(test)]
mod tests {
    // The config and log commands are for the host window only (defence in depth behind
    // capabilities/host.json). Nothing here writes a file: only refusals and one read.
    // Moved from src-tauri/tests/us_002_app_files.rs.

    use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
    use crate::build_app;
    use serde_json::{json, Value};
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::{App, Manager};

    fn started_app() -> App<tauri::test::MockRuntime> {
        let mut app = build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        app
    }

    fn invoke(app: &App<tauri::test::MockRuntime>, label: &str, cmd: &str, body: Value) -> Result<Value, Value> {
        let webview = app.get_webview_window(label).expect("window exists");
        get_ipc_response(
            &webview,
            InvokeRequest {
                cmd: cmd.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: InvokeBody::Json(body),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|r| r.deserialize::<Value>().expect("json response"))
    }

    #[test]
    fn the_audience_window_cannot_use_the_config_or_log_commands() {
        let app = started_app();
        let cases = [
            ("config_load", json!({})),
            ("config_save", json!({ "text": "{\"configVersion\":1}", "knownVersion": 1 })),
            ("log_append", json!({ "line": "x" })),
            ("log_open_folder", json!({})),
        ];
        for (cmd, body) in cases {
            let denied = invoke(&app, AUDIENCE_LABEL, cmd, body);
            assert!(denied.is_err(), "{cmd} must be refused for the audience window");
            assert!(denied.unwrap_err().to_string().contains("DENIED"), "{cmd}");
        }
    }

    #[test]
    fn the_host_window_can_read_the_config_status() {
        let app = started_app();
        let status = invoke(&app, HOST_LABEL, "config_load", json!({})).expect("host may load");
        assert!(["missing", "text", "corrupt"].contains(&status["status"].as_str().unwrap()));
    }
}
