//! Session 16: the audience window's one way to reach the host (PRD US-001-AC3, its exception,
//! approved by Alfian on 4 December 2026): a mouse or trackpad wheel intent over live text,
//! passed to the host window as an event. It changes no state here; the host's presenting
//! reducer decides. Validation is in `presenter_core::wheel`.

use presenter_core::wheel::parse_intent;
use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use serde_json::Value;
use tauri::{Emitter, Manager, Runtime, Webview};

/// Event carrying a wheel intent to the host window.
/// Must equal `AUDIENCE_WHEEL_EVENT` in `src/platform/tauri.ts`.
pub const AUDIENCE_WHEEL_EVENT: &str = "audience://wheel";

/// Forward a wheel intent from the audience window to the host window. Granted to the audience
/// window only (capabilities/audience.json); also refused here for any other window.
#[tauri::command]
pub fn audience_wheel<R: Runtime>(webview: Webview<R>, intent: Value) -> Result<(), String> {
    if webview.label() != AUDIENCE_LABEL || webview.window().label() != AUDIENCE_LABEL {
        return Err("WHEEL-DENIED: only the audience window sends wheel intents".into());
    }
    let intent = parse_intent(&intent).ok_or_else(|| "WHEEL-INVALID: not a wheel intent".to_string())?;
    webview.app_handle().emit_to(HOST_LABEL, AUDIENCE_WHEEL_EVENT, intent).map_err(|e| e.to_string())
}
