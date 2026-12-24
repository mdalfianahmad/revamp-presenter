//! Thin Tauri shell. Pure logic lives in `core` (package `core`, lib `presenter_core`).
//!
//! Extension point: later sessions add one `mod` per concern (e.g. `windows.rs`, `fetch.rs`),
//! register its commands in `build_app`, add the command names to `build.rs`, and grant them
//! per window in `capabilities/`. Do not restructure.

mod app_files;
mod open_folder;
pub mod windows;
pub mod fetch;
pub mod pdf_store;
pub mod cache;
pub mod open_external;
pub mod sunnah;
pub mod screenshot;
pub mod lifecycle;
pub mod audience_wheel;
pub mod bundled_pdf;
pub mod remote;

pub use audience_wheel::AUDIENCE_WHEEL_EVENT;

use presenter_core::windows::{startup_windows, AUDIENCE_LABEL, HOST_LABEL};
use presenter_core::presenting::{fill_by_moving, PRESENTING_BASE};
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{Builder, Emitter, Manager, Runtime, State, Webview, WebviewUrl, WebviewWindowBuilder};

/// Event carrying presenting state to the audience window.
/// Must equal `PRESENTING_EVENT` in `src/platform/tauri.ts`.
pub const PRESENTING_EVENT: &str = "presenting://state";

/// Last published presenting state, opaque JSON. Typed by area F (`src/presenting/`).
#[derive(Default)]
struct PresentingSnapshot(Mutex<Option<Value>>);

/// Read the last published presenting state. Granted to host and audience.
#[tauri::command]
fn presenting_get(snapshot: State<'_, PresentingSnapshot>) -> Option<Value> {
    snapshot.0.lock().map(|s| s.clone()).unwrap_or(None)
}

/// Publish presenting state. Granted to the host window only (capabilities/host.json);
/// also refused here for any other window, as defence in depth (US-001-AC3).
///
/// With `kept`, `state` is a step (S33-lag, `presenter_core::presenting`): the named payload values
/// are those of the state before it. The audience window is sent the step as `{state, kept}` and
/// fills it itself. Nothing here copies or writes out what is kept, so a page turn costs the same
/// for a PDF of any length. Refused with `PRESENTING-BASE`, nothing changed, when it cannot be filled.
#[tauri::command]
fn presenting_publish<R: Runtime>(
    webview: Webview<R>,
    snapshot: State<'_, PresentingSnapshot>,
    state: Value,
    kept: Option<Vec<String>>,
) -> Result<(), String> {
    if webview.label() != HOST_LABEL || webview.window().label() != HOST_LABEL {
        return Err("PRESENTING-DENIED: only the host window may change presenting state".into());
    }
    if let Some(kept) = kept {
        let mut whole = state.clone();
        {
            let mut held = snapshot.0.lock().map_err(|e| e.to_string())?;
            if !held.as_mut().is_some_and(|before| fill_by_moving(before, &mut whole, &kept)) {
                return Err(format!("{PRESENTING_BASE}: no state to take {kept:?} from"));
            }
            *held = Some(whole);
        }
        let emitted = webview.app_handle().emit_to(AUDIENCE_LABEL, PRESENTING_EVENT, json!({ "state": &state, "kept": &kept }));
        remote::published_step(webview.app_handle(), state, kept);
        return emitted.map_err(|e| e.to_string());
    }
    *snapshot.0.lock().map_err(|e| e.to_string())? = Some(state.clone());
    let emitted = webview.app_handle().emit_to(AUDIENCE_LABEL, PRESENTING_EVENT, &state);
    // The tablet server takes the state over (no copy); with tablet displays off it only keeps it.
    remote::published(webview.app_handle(), state);
    emitted.map_err(|e| e.to_string())
}

/// Configure the app: state, commands, and the startup windows from `core::windows`.
pub fn build_app<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    builder
        .manage(PresentingSnapshot::default())
        .manage(windows::AudienceGuard::default())
        .manage(sunnah::SunnahState::default())
        .manage(screenshot::ClipboardState::default())
        .plugin(lifecycle::plugin())
        .invoke_handler(tauri::generate_handler![
            presenting_get,
            presenting_publish,
            app_files::config_load,
            app_files::config_save,
            app_files::log_append,
            app_files::log_open_folder,
            windows::monitors_list,
            windows::audience_apply,
            fetch::page_fetch,
            pdf_store::pdf_save,
            pdf_store::pdf_read,
            cache::cache_page_get,
            cache::cache_page_put,
            cache::cache_image_get,
            cache::cache_image_fetch,
            cache::cache_stats,
            cache::cache_state_get,
            cache::cache_state_put,
            open_external::open_external,
            sunnah::sunnah_open,
            sunnah::sunnah_set_bounds,
            sunnah::sunnah_set_visible,
            sunnah::sunnah_set_script,
            sunnah::sunnah_close,
            screenshot::screenshot_capture,
            screenshot::clipboard_write_png,
            lifecycle::update_info,
            lifecycle::update_feed,
            lifecycle::update_install,
            lifecycle::app_quit,
            audience_wheel::audience_wheel,
            bundled_pdf::bundled_pdf_read,
            pdf_store::qasidah_pdf_add,
            pdf_store::qasidah_pdf_remove,
            remote::remote_apply,
            remote::remote_status
        ])
        .setup(|app| {
            app_files::register(app)?;
            pdf_store::register(app)?;
            cache::register(app)?;
            remote::register(app);
            for spec in startup_windows() {
                WebviewWindowBuilder::new(app, spec.label, WebviewUrl::App(spec.url.into()))
                    .title(spec.title)
                    .inner_size(spec.width, spec.height)
                    .visible(spec.visible)
                    .build()?;
            }
            Ok(())
        })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    build_app(tauri::Builder::default())
        .plugin(lifecycle::single_instance())
        .plugin(lifecycle::updater_plugin())
        .manage(lifecycle::UpdaterRegistered)
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
