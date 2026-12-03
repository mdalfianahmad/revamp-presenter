//! Commands for the config file, the log and the log folder (US-002, US-003).
//! Thin: the logic is in `core::config_store` and `core::log`. All four commands are granted
//! to the host window only (capabilities/host.json) and refused here for any other window.

use presenter_core::config_store::{ConfigStore, LoadOutcome, SaveError};
use presenter_core::log::Logger;
use presenter_core::windows::HOST_LABEL;
use serde_json::{json, Value};
use tauri::{Manager, Runtime, State, WebviewWindow};

fn host_only<R: Runtime>(window: &WebviewWindow<R>) -> Result<(), String> {
    if window.label() == HOST_LABEL {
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
pub fn config_load<R: Runtime>(window: WebviewWindow<R>, store: State<'_, ConfigStore>) -> Result<Value, String> {
    host_only(&window)?;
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
    window: WebviewWindow<R>,
    store: State<'_, ConfigStore>,
    text: String,
    known_version: i64,
) -> Result<(), String> {
    host_only(&window)?;
    store.save(&text, known_version).map_err(|e| match e {
        SaveError::Newer { .. } => format!("CONFIG-NEWER: {e}"),
        other => format!("CONFIG-SAVE: {other}"),
    })
}

#[tauri::command]
pub fn log_append<R: Runtime>(window: WebviewWindow<R>, logger: State<'_, Logger>, line: String) -> Result<(), String> {
    host_only(&window)?;
    logger.append(&line).map_err(|e| format!("LOG-WRITE: {e}"))
}

#[tauri::command]
pub fn log_open_folder<R: Runtime>(window: WebviewWindow<R>, logger: State<'_, Logger>) -> Result<(), String> {
    host_only(&window)?;
    std::fs::create_dir_all(logger.dir()).map_err(|e| format!("LOG-OPEN: {e}"))?;
    crate::open_folder::open_in_file_manager(logger.dir()).map_err(|e| format!("LOG-OPEN: {e}"))
}
