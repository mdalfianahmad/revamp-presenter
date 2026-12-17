//! The audience window: list monitors, create, move, fullscreen and close it (PRD G, session 4).
//! Thin: the decision of WHERE it goes is `src/displays/placement.ts`; this module only carries it
//! out. Mechanism recorded in SPIKES.md (d): the window is created hidden and undecorated, moved
//! onto the chosen monitor, then made fullscreen on it (`set_fullscreen_on_monitor` on Windows and
//! Linux, `set_simple_fullscreen` on macOS: no new Space, menu bar and dock hidden), then shown.
//!
//! There is only ever one audience window: it has one label, every change goes through
//! `apply_audience`, and calls are serialised by a lock. The app closing the window here uses
//! `destroy`, which does not send `CloseRequested`; only the person closing it does, and only that
//! path emits `AUDIENCE_CLOSED_EVENT` to the host (US-035-AC3: a window the app closes because
//! placement changed is not a user close).

#[cfg(target_os = "macos")]
use presenter_core::windows::{monitor_points, MACOS_AUDIENCE_LEVEL, MACOS_NORMAL_LEVEL};
use presenter_core::windows::{startup_windows, AUDIENCE_LABEL, HOST_LABEL};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
#[cfg(target_os = "macos")]
use tauri::LogicalPosition;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Position, Runtime, State, Webview, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

/// Event sent to the host when the person closes the audience window.
/// Must equal `AUDIENCE_CLOSED_EVENT` in `src/platform/tauri.ts`.
pub const AUDIENCE_CLOSED_EVENT: &str = "audience://closed-by-user";

/// A monitor's identity for matching: position and size, physical pixels.
pub type Geometry = (i32, i32, u32, u32);

/// What the audience window should be (parsed from the JSON `AudienceWindowSpec` of the bridge).
#[derive(Debug, Clone, PartialEq)]
pub enum AudienceSpec {
    Fullscreen { x: i32, y: i32 },
    Fallback { title: String, width: f64, height: f64 },
    None,
}

fn number(v: &Value, key: &str) -> Result<f64, String> {
    v.get(key)
        .and_then(Value::as_f64)
        .filter(|n| n.is_finite())
        .ok_or_else(|| format!("AUDIENCE-SPEC: `{key}` must be a number"))
}

/// Read a spec sent by the page. Anything that is not one of the three kinds is refused.
pub fn parse_spec(v: &Value) -> Result<AudienceSpec, String> {
    match v.get("kind").and_then(Value::as_str) {
        Some("none") => Ok(AudienceSpec::None),
        Some("fullscreen") => {
            let monitor = v.get("monitor").ok_or("AUDIENCE-SPEC: fullscreen needs a monitor")?;
            Ok(AudienceSpec::Fullscreen { x: number(monitor, "x")? as i32, y: number(monitor, "y")? as i32 })
        }
        Some("fallback") => {
            let title = v.get("title").and_then(Value::as_str).ok_or("AUDIENCE-SPEC: fallback needs a title")?;
            let (width, height) = (number(v, "width")?, number(v, "height")?);
            if width < 1.0 || height < 1.0 {
                return Err("AUDIENCE-SPEC: fallback size must be positive".into());
            }
            Ok(AudienceSpec::Fallback { title: title.to_string(), width, height })
        }
        _ => Err("AUDIENCE-SPEC: unknown kind".into()),
    }
}

/// Index of the monitor holding the host window: the one with the host's monitor geometry.
pub fn host_index(monitors: &[Geometry], host: Option<Geometry>) -> Option<usize> {
    let host = host?;
    monitors.iter().position(|m| *m == host)
}

fn geometry(m: &tauri::Monitor) -> Geometry {
    (m.position().x, m.position().y, m.size().width, m.size().height)
}

/// The connected monitors and which one holds the host window. Host window only.
#[tauri::command]
pub async fn monitors_list<R: Runtime>(webview: Webview<R>) -> Result<Value, String> {
    if webview.label() != HOST_LABEL || webview.window().label() != HOST_LABEL {
        return Err("DISPLAY-DENIED: only the host window may list monitors".into());
    }
    let window = webview.window();
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let primary = window.primary_monitor().map_err(|e| e.to_string())?.map(|m| geometry(&m));
    let host = window.current_monitor().map_err(|e| e.to_string())?.map(|m| geometry(&m));
    let geometries: Vec<Geometry> = monitors.iter().map(geometry).collect();
    let list: Vec<Value> = monitors
        .iter()
        .map(|m| {
            let g = geometry(m);
            json!({
                "name": m.name().cloned().unwrap_or_default(),
                "x": g.0, "y": g.1, "width": g.2, "height": g.3,
                "scale": m.scale_factor(),
                "primary": primary == Some(g),
            })
        })
        .collect();
    Ok(json!({ "monitors": list, "hostIndex": host_index(&geometries, host) }))
}

/// Shared state of the audience window code.
#[derive(Default)]
pub struct AudienceGuard {
    /// Serialises every change to the audience window.
    lock: Mutex<()>,
    /// The close listener is on the current audience window (reset when that window is destroyed).
    hooked: Arc<AtomicBool>,
}

fn audience_url() -> &'static str {
    startup_windows()
        .into_iter()
        .find(|w| w.label == AUDIENCE_LABEL)
        .map(|w| w.url)
        .unwrap_or("audience.html")
}

/// Put the window on the monitor at physical position `(x, y)` and make it fill that monitor.
///
/// macOS (US-034-AC5): the window is moved and sized in points worked out from the TARGET
/// monitor's own scale (`presenter_core::windows::monitor_points`). The window library converts a
/// physical position with the scale of the screen the window is on at that moment, and
/// `set_simple_fullscreen` sizes the window to whatever screen it believes the window is on; both
/// go wrong when the two screens differ in scale. So: move in points, simple fullscreen (no new
/// Space), then set the monitor's exact rectangle again.
///
/// Menu bar (US-034-AC5, owner report 17 December 2026): simple fullscreen only AUTO-hides the
/// menu bar and dock, and macOS hides them only on the display of the window in use (the host's),
/// so the external display kept its menu bar. The window is raised above the menu bar
/// (`MACOS_AUDIENCE_LEVEL`) while fullscreen.
#[cfg(target_os = "macos")]
fn fullscreen_on<R: Runtime>(w: &WebviewWindow<R>, x: i32, y: i32) -> tauri::Result<()> {
    let target = w
        .available_monitors()?
        .iter()
        .find(|m| (m.position().x, m.position().y) == (x, y))
        .and_then(|m| monitor_points(geometry(m), m.scale_factor()));
    match target {
        Some((px, py, width, height)) => {
            w.set_position(LogicalPosition::new(px, py))?;
            w.set_simple_fullscreen(true)?;
            w.set_size(LogicalSize::new(width, height))?;
            w.set_position(LogicalPosition::new(px, py))?;
        }
        // The monitor is gone since the page listed it: the placement loop sends a new spec.
        None => {
            w.set_position(Position::Physical(PhysicalPosition::new(x, y)))?;
            w.set_simple_fullscreen(true)?;
        }
    }
    set_level(w, MACOS_AUDIENCE_LEVEL)
}

/// Set the window's AppKit level (`NSWindow.setLevel`, crate `objc2-app-kit`), on the main thread
/// as AppKit requires.
#[cfg(target_os = "macos")]
fn set_level<R: Runtime>(w: &WebviewWindow<R>, level: isize) -> tauri::Result<()> {
    let window = w.clone();
    w.run_on_main_thread(move || {
        if let Ok(ptr) = window.ns_window() {
            // SAFETY: `ns_window` is this window's live `NSWindow` (non-null when Ok), and this
            // closure runs on the main thread, where AppKit windows may be used.
            let ns_window = unsafe { &*(ptr as *const objc2_app_kit::NSWindow) };
            ns_window.setLevel(level);
        }
    })
}
#[cfg(not(target_os = "macos"))]
fn fullscreen_on<R: Runtime>(w: &WebviewWindow<R>, x: i32, y: i32) -> tauri::Result<()> {
    w.set_position(Position::Physical(PhysicalPosition::new(x, y)))?;
    w.set_fullscreen_on_monitor(PhysicalPosition::new(x as f64, y as f64))
}

#[cfg(target_os = "macos")]
fn leave_fullscreen<R: Runtime>(w: &WebviewWindow<R>) -> tauri::Result<()> {
    set_level(w, MACOS_NORMAL_LEVEL)?;
    w.set_simple_fullscreen(false)
}
#[cfg(not(target_os = "macos"))]
fn leave_fullscreen<R: Runtime>(w: &WebviewWindow<R>) -> tauri::Result<()> {
    w.set_fullscreen(false)
}

/// The audience window, created hidden when it does not exist. Never creates a second one.
fn audience_window<R: Runtime>(app: &AppHandle<R>) -> Result<WebviewWindow<R>, String> {
    if let Some(w) = app.get_webview_window(AUDIENCE_LABEL) {
        return Ok(w);
    }
    WebviewWindowBuilder::new(app, AUDIENCE_LABEL, WebviewUrl::App(audience_url().into()))
        .visible(false)
        .decorations(false)
        .build()
        .map_err(|e| e.to_string())
}

/// Tell the host when the person closes the window. `CloseRequested` is sent for the person's
/// close only; this module closes with `destroy`, which does not send it.
fn hook_close<R: Runtime>(app: &AppHandle<R>, window: &WebviewWindow<R>, hooked: &Arc<AtomicBool>) {
    if hooked.swap(true, Ordering::SeqCst) {
        return;
    }
    let (app, hooked, this) = (app.clone(), hooked.clone(), window.clone());
    window.on_window_event(move |event| match event {
        // Session 9, ruling G (US-047-AC4): the fullscreen window (no title bar) is never closed
        // by a close request such as Alt+F4; only Stop-and-quit, display removal or app exit
        // close it, through `destroy`.
        WindowEvent::CloseRequested { api, .. } if matches!(this.is_decorated(), Ok(false)) => api.prevent_close(),
        WindowEvent::CloseRequested { .. } => {
            let _ = app.emit_to(HOST_LABEL, AUDIENCE_CLOSED_EVENT, ());
        }
        WindowEvent::Destroyed => hooked.store(false, Ordering::SeqCst),
        _ => {}
    });
}

/// Make the audience window match `spec`: at most one window exists afterwards.
pub fn apply_audience<R: Runtime>(app: &AppHandle<R>, guard: &AudienceGuard, spec: &AudienceSpec) -> Result<(), String> {
    let _one_at_a_time = guard.lock.lock().map_err(|e| e.to_string())?;
    let err = |e: tauri::Error| e.to_string();
    match spec {
        AudienceSpec::None => {
            if let Some(w) = app.get_webview_window(AUDIENCE_LABEL) {
                w.destroy().map_err(err)?;
            }
        }
        AudienceSpec::Fullscreen { x, y } => {
            let w = audience_window(app)?;
            hook_close(app, &w, &guard.hooked);
            leave_fullscreen(&w).map_err(err)?;
            w.set_decorations(false).map_err(err)?;
            fullscreen_on(&w, *x, *y).map_err(err)?;
            w.show().map_err(err)?;
        }
        AudienceSpec::Fallback { title, width, height } => {
            let w = audience_window(app)?;
            hook_close(app, &w, &guard.hooked);
            leave_fullscreen(&w).map_err(err)?;
            w.set_decorations(true).map_err(err)?;
            w.set_resizable(true).map_err(err)?;
            w.set_title(title).map_err(err)?;
            w.set_size(LogicalSize::new(*width, *height)).map_err(err)?;
            w.center().map_err(err)?;
            w.show().map_err(err)?;
        }
    }
    Ok(())
}

/// Apply a placement. Host window only (the audience window may not move itself).
#[tauri::command]
pub async fn audience_apply<R: Runtime>(
    webview: Webview<R>,
    guard: State<'_, AudienceGuard>,
    spec: Value,
) -> Result<(), String> {
    if webview.label() != HOST_LABEL || webview.window().label() != HOST_LABEL {
        return Err("DISPLAY-DENIED: only the host window may place the audience window".into());
    }
    let spec = parse_spec(&spec)?;
    apply_audience(webview.app_handle(), &guard, &spec)
}

#[cfg(test)]
mod tests {
    use super::*;

    // US-034-AC2
    #[test]
    fn us_034_ac2_host_monitor_is_found_by_position_and_size() {
        let list = [(0, 0, 1440, 900), (1440, 0, 1920, 1080)];
        assert_eq!(host_index(&list, Some((1440, 0, 1920, 1080))), Some(1));
        assert_eq!(host_index(&list, Some((0, 0, 1440, 900))), Some(0));
        assert_eq!(host_index(&list, Some((5, 5, 10, 10))), None, "an unknown monitor is not guessed");
        assert_eq!(host_index(&list, None), None);
    }

    // US-034-AC4
    #[test]
    fn us_034_ac4_fullscreen_spec_is_read_and_a_bad_spec_is_refused() {
        let ok = json!({"kind":"fullscreen","monitor":{"x":1440,"y":-20,"width":1920,"height":1080,"scale":1},"decorations":false});
        assert_eq!(parse_spec(&ok), Ok(AudienceSpec::Fullscreen { x: 1440, y: -20 }));
        assert!(parse_spec(&json!({"kind":"fullscreen"})).is_err());
        assert!(parse_spec(&json!({"kind":"fullscreen","monitor":{"x":"a","y":0}})).is_err());
        assert!(parse_spec(&json!({"kind":"maximise"})).is_err());
        assert!(parse_spec(&json!({})).is_err());
    }

    // US-035-AC1
    #[test]
    fn us_035_ac1_fallback_spec_carries_title_and_size_and_none_is_none() {
        let spec = json!({"kind":"fallback","title":"Revamp Presenter: Audience","width":1280,"height":720,"resizable":true,"decorations":true});
        assert_eq!(
            parse_spec(&spec),
            Ok(AudienceSpec::Fallback { title: "Revamp Presenter: Audience".into(), width: 1280.0, height: 720.0 })
        );
        assert_eq!(parse_spec(&json!({"kind":"none"})), Ok(AudienceSpec::None));
        assert!(parse_spec(&json!({"kind":"fallback","title":"t","width":0,"height":720})).is_err());
        assert!(parse_spec(&json!({"kind":"fallback","width":1280,"height":720})).is_err());
    }
}
