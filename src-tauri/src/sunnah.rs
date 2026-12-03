//! Session 8: the Sunnah surface (US-037, US-014-AC5). sunnah.com in a separate web surface
//! inside the host window, by the mechanism SPIKES.md (b) recorded:
//!
//! - a child webview added to the host window with `Window::add_child` (needs the `unstable`
//!   feature of `tauri`), placed over the Sunnah view's area;
//! - when that cannot be made, the fallback behind the same command: a borderless window owned
//!   by the host (`parent`), kept over the same area as the host window moves.
//!
//! The page's script (the hide stylesheet, built from config by `src/sunnah/stylesheet.ts`) runs
//! before the page's own scripts and again after each page load, so a new script given with
//! `sunnah_set_script` applies from the next load (US-037-AC2, AC3). Every navigation is
//! checked against the allowed hosts; a refused one is reported to the host page, which logs
//! `SUNNAH-NAV` (US-037-AC4). Page loads are reported too (US-038).
//!
//! The surface gets NO app API (US-014-AC5): it loads a remote origin, which no capability in
//! `capabilities/` grants (they name the host and audience windows for the app's own pages only,
//! with no `remote` URLs), its label is in no capability, and every command here refuses any
//! caller but the host page (checked by webview label: the surface sits in the host window).
//!
//! OS-specific: none beyond what Tauri does per platform (`docs/PLATFORM.md`).

use presenter_core::windows::HOST_LABEL;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use tauri::webview::{PageLoadEvent, PageLoadPayload, WebviewBuilder};
use tauri::{
    AppHandle, Emitter, EventTarget, LogicalPosition, LogicalSize, Manager, Rect, Runtime, State, Url, Webview,
    WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent,
};

/// Event carrying `{type: "load", phase, url}` and `{type: "blocked", url}` to the host page.
/// Must equal `SUNNAH_EVENT` in `src/platform/tauri.ts`.
pub const SUNNAH_EVENT: &str = "sunnah://event";
/// Label of the child webview (the chosen mechanism).
pub const SUNNAH_LABEL: &str = "sunnah";
/// Label of the owned window (the fallback).
pub const SUNNAH_FALLBACK_LABEL: &str = "sunnah-fallback";

/// The area the surface covers, in CSS pixels of the host page (logical pixels of the window).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// What the host page asks for.
#[derive(Clone, Debug)]
pub struct SurfaceSpec {
    pub url: String,
    pub bounds: Bounds,
    pub script: String,
    pub allowed_hosts: Vec<String>,
    pub visible: bool,
}

/// Which mechanism holds the surface now.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mechanism {
    ChildWebview,
    OwnedWindow,
}

/// Shared by the surface's handlers: read at every navigation and page load.
#[derive(Default)]
struct Live {
    script: String,
    allowed_hosts: Vec<String>,
    bounds: Option<Bounds>,
    mechanism: Option<Mechanism>,
    /// The surface is shown (the window capture includes it only then).
    visible: bool,
    /// The host window's move and resize events are followed (fallback only, hooked once).
    following: bool,
}

/// App state of the Sunnah surface.
#[derive(Default)]
pub struct SunnahState {
    live: Arc<Mutex<Live>>,
}

/// An http or https URL whose host is an allowed host or a subdomain of one (case-insensitive).
/// The same rule as `isAllowedUrl` in `src/sunnah/hosts.ts`.
pub fn allowed_url(url: &Url, allowed_hosts: &[String]) -> bool {
    if url.scheme() != "https" && url.scheme() != "http" {
        return false;
    }
    let Some(host) = url.host_str().map(|h| h.to_ascii_lowercase()) else {
        return false;
    };
    allowed_hosts.iter().any(|a| {
        let a = a.to_ascii_lowercase();
        !a.is_empty() && (host == a || host.ends_with(&format!(".{a}")))
    })
}

/// A navigation the surface may make: an allowed URL, or an empty frame (`about:blank`,
/// `about:srcdoc`), which cannot leave the page. The same rule as `isAllowedNavigation` in
/// `src/sunnah/hosts.ts`.
pub fn allowed_navigation(url: &Url, allowed_hosts: &[String]) -> bool {
    matches!(url.as_str(), "about:blank" | "about:srcdoc") || allowed_url(url, allowed_hosts)
}

fn host_only<R: Runtime>(window: &Window<R>) -> Result<(), String> {
    if window.label() != HOST_LABEL {
        return Err("SUNNAH-DENIED: only the host window may use the Sunnah surface".into());
    }
    Ok(())
}

fn emit_to_host<R: Runtime>(app: &AppHandle<R>, payload: Value) {
    let _ = app.emit_to(EventTarget::webview_window(HOST_LABEL), SUNNAH_EVENT, payload);
}

/// The navigation filter both mechanisms install.
fn navigation_filter<R: Runtime>(app: AppHandle<R>, live: Arc<Mutex<Live>>) -> impl Fn(&Url) -> bool + Send + 'static {
    move |url: &Url| {
        let hosts = live.lock().map(|l| l.allowed_hosts.clone()).unwrap_or_default();
        let ok = allowed_navigation(url, &hosts);
        if !ok {
            emit_to_host(&app, json!({ "type": "blocked", "url": url.as_str() }));
        }
        ok
    }
}

/// After each load the current script runs again and the host page hears of it.
fn on_load<R: Runtime>(app: &AppHandle<R>, live: &Arc<Mutex<Live>>, payload: &PageLoadPayload<'_>, eval: impl FnOnce(&str)) {
    let phase = match payload.event() {
        PageLoadEvent::Started => "started",
        PageLoadEvent::Finished => {
            let script = live.lock().map(|l| l.script.clone()).unwrap_or_default();
            eval(&script);
            "finished"
        }
    };
    emit_to_host(app, json!({ "type": "load", "phase": phase, "url": payload.url().as_str() }));
}

/// Where the owned window goes: the host window's content origin plus the area, in logical
/// screen coordinates.
fn owned_position<R: Runtime>(host: &Window<R>, b: Bounds) -> tauri::Result<LogicalPosition<f64>> {
    let scale = host.scale_factor()?;
    let origin = host.inner_position()?.to_logical::<f64>(scale);
    Ok(LogicalPosition::new(origin.x + b.x, origin.y + b.y))
}

fn place_owned<R: Runtime>(host: &Window<R>, owned: &WebviewWindow<R>, b: Bounds) -> tauri::Result<()> {
    owned.set_position(owned_position(host, b)?)?;
    owned.set_size(LogicalSize::new(b.width, b.height))
}

/// Close whichever surface exists.
pub fn close_surface<R: Runtime>(app: &AppHandle<R>, state: &SunnahState) {
    if let Some(child) = app.get_webview(SUNNAH_LABEL) {
        let _ = child.close();
    }
    if let Some(owned) = app.get_webview_window(SUNNAH_FALLBACK_LABEL) {
        let _ = owned.destroy();
    }
    if let Ok(mut live) = state.live.lock() {
        live.mechanism = None;
        live.bounds = None;
        live.visible = false;
    }
}

/// The chosen mechanism: a child webview of the host window.
fn open_child<R: Runtime>(host: &Window<R>, state: &SunnahState, url: Url, spec: &SurfaceSpec) -> tauri::Result<Webview<R>> {
    let app = host.app_handle().clone();
    let (load_app, load_live) = (app.clone(), state.live.clone());
    let builder = WebviewBuilder::new(SUNNAH_LABEL, WebviewUrl::External(url))
        .initialization_script(spec.script.clone())
        .on_navigation(navigation_filter(app.clone(), state.live.clone()))
        .on_page_load(move |webview, payload| on_load(&load_app, &load_live, &payload, |s| drop(webview.eval(s))));
    let b = spec.bounds;
    let child = host.add_child(builder, LogicalPosition::new(b.x, b.y), LogicalSize::new(b.width, b.height))?;
    if !spec.visible {
        child.hide()?;
    }
    Ok(child)
}

/// The fallback: a borderless window owned by the host, kept over the same area.
fn open_owned<R: Runtime>(host: &Window<R>, state: &SunnahState, url: Url, spec: &SurfaceSpec) -> tauri::Result<WebviewWindow<R>> {
    let app = host.app_handle().clone();
    let host_window = app
        .get_webview_window(HOST_LABEL)
        .ok_or(tauri::Error::WindowNotFound)?;
    let (load_app, load_live) = (app.clone(), state.live.clone());
    let b = spec.bounds;
    let at = owned_position(host, b)?;
    let owned = WebviewWindowBuilder::new(&app, SUNNAH_FALLBACK_LABEL, WebviewUrl::External(url))
        .initialization_script(spec.script.clone())
        .on_navigation(navigation_filter(app.clone(), state.live.clone()))
        .on_page_load(move |window, payload| on_load(&load_app, &load_live, &payload, |s| drop(window.eval(s))))
        .title("")
        .decorations(false)
        .resizable(false)
        .skip_taskbar(true)
        .focused(false)
        .visible(spec.visible)
        .inner_size(b.width, b.height)
        .position(at.x, at.y)
        .parent(&host_window)?
        .build()?;
    let mut live = state.live.lock().map_err(|_| tauri::Error::WindowNotFound)?;
    if !live.following {
        live.following = true;
        let (follow_app, follow_live) = (app.clone(), state.live.clone());
        host.on_window_event(move |event| {
            if !matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }) {
                return;
            }
            let bounds = follow_live.lock().ok().and_then(|l| l.bounds);
            let (Some(b), Some(host), Some(owned)) =
                (bounds, follow_app.get_window(HOST_LABEL), follow_app.get_webview_window(SUNNAH_FALLBACK_LABEL))
            else {
                return;
            };
            let _ = place_owned(&host, &owned, b);
        });
    }
    Ok(owned)
}

/// Open the surface for `spec` in `host` (replacing any surface). Tries the child webview and,
/// when it cannot be made (or `force_owned`), the owned window. Returns the mechanism used.
pub fn open_surface<R: Runtime>(host: &Window<R>, state: &SunnahState, spec: &SurfaceSpec, force_owned: bool) -> Result<Mechanism, String> {
    host_only(host)?;
    let url = Url::parse(&spec.url).map_err(|_| "SUNNAH-NAV: the Sunnah address is not a link".to_string())?;
    if !allowed_url(&url, &spec.allowed_hosts) {
        return Err("SUNNAH-NAV: the Sunnah address is not on an allowed host".into());
    }
    close_surface(host.app_handle(), state);
    {
        let mut live = state.live.lock().map_err(|e| e.to_string())?;
        live.script = spec.script.clone();
        live.allowed_hosts = spec.allowed_hosts.clone();
        live.bounds = Some(spec.bounds);
        live.visible = spec.visible;
    }
    let child_error = if force_owned {
        "the child webview was not tried".to_string()
    } else {
        match open_child(host, state, url.clone(), spec) {
            Ok(_) => {
                state.live.lock().map_err(|e| e.to_string())?.mechanism = Some(Mechanism::ChildWebview);
                return Ok(Mechanism::ChildWebview);
            }
            Err(e) => e.to_string(),
        }
    };
    match open_owned(host, state, url, spec) {
        Ok(_) => {
            state.live.lock().map_err(|e| e.to_string())?.mechanism = Some(Mechanism::OwnedWindow);
            Ok(Mechanism::OwnedWindow)
        }
        Err(e) => Err(format!("SUNNAH-SURFACE: no surface could be made ({child_error}; {e})")),
    }
}

/// Move or resize the surface.
pub fn set_bounds<R: Runtime>(host: &Window<R>, state: &SunnahState, b: Bounds) -> Result<(), String> {
    host_only(host)?;
    state.live.lock().map_err(|e| e.to_string())?.bounds = Some(b);
    let app = host.app_handle();
    if let Some(child) = app.get_webview(SUNNAH_LABEL) {
        child
            .set_bounds(Rect { position: LogicalPosition::new(b.x, b.y).into(), size: LogicalSize::new(b.width, b.height).into() })
            .map_err(|e| e.to_string())?;
    }
    if let Some(owned) = app.get_webview_window(SUNNAH_FALLBACK_LABEL) {
        place_owned(host, &owned, b).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Show or hide the surface (no reload).
pub fn set_visible<R: Runtime>(host: &Window<R>, state: &SunnahState, visible: bool) -> Result<(), String> {
    host_only(host)?;
    if let Ok(mut live) = state.live.lock() {
        live.visible = visible;
    }
    let app = host.app_handle();
    let err = |e: tauri::Error| e.to_string();
    if let Some(child) = app.get_webview(SUNNAH_LABEL) {
        if visible { child.show().map_err(err)? } else { child.hide().map_err(err)? }
    }
    if let Some(owned) = app.get_webview_window(SUNNAH_FALLBACK_LABEL) {
        if visible { owned.show().map_err(err)? } else { owned.hide().map_err(err)? }
    }
    Ok(())
}

/// The script used from the next page load on.
pub fn set_script<R: Runtime>(host: &Window<R>, state: &SunnahState, script: String) -> Result<(), String> {
    host_only(host)?;
    state.live.lock().map_err(|e| e.to_string())?.script = script;
    Ok(())
}

/// The mechanism holding the surface now, if any.
pub fn mechanism(state: &SunnahState) -> Option<Mechanism> {
    state.live.lock().ok().and_then(|l| l.mechanism)
}

/// The surface's mechanism and area while it is shown, else None (the window capture composes it).
pub fn shown(state: &SunnahState) -> Option<(Mechanism, Bounds)> {
    let live = state.live.lock().ok()?;
    if !live.visible {
        return None;
    }
    Some((live.mechanism?, live.bounds?))
}

/// The calling page must be the host page itself: the surface lives in the host window, so the
/// window label alone does not tell them apart.
fn host_page<R: Runtime>(caller: &Webview<R>) -> Result<Window<R>, String> {
    if caller.label() != HOST_LABEL {
        return Err("SUNNAH-DENIED: only the host page may use the Sunnah surface".into());
    }
    Ok(caller.window())
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn sunnah_open<R: Runtime>(
    webview: Webview<R>,
    state: State<'_, SunnahState>,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    script: String,
    allowed_hosts: Vec<String>,
    visible: bool,
) -> Result<(), String> {
    let spec = SurfaceSpec { url, bounds: Bounds { x, y, width, height }, script, allowed_hosts, visible };
    open_surface(&host_page(&webview)?, &state, &spec, false).map(|_| ())
}

#[tauri::command]
pub async fn sunnah_set_bounds<R: Runtime>(
    webview: Webview<R>,
    state: State<'_, SunnahState>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    set_bounds(&host_page(&webview)?, &state, Bounds { x, y, width, height })
}

#[tauri::command]
pub async fn sunnah_set_visible<R: Runtime>(webview: Webview<R>, state: State<'_, SunnahState>, visible: bool) -> Result<(), String> {
    set_visible(&host_page(&webview)?, &state, visible)
}

#[tauri::command]
pub async fn sunnah_set_script<R: Runtime>(webview: Webview<R>, state: State<'_, SunnahState>, script: String) -> Result<(), String> {
    set_script(&host_page(&webview)?, &state, script)
}

#[tauri::command]
pub async fn sunnah_close<R: Runtime>(webview: Webview<R>, state: State<'_, SunnahState>) -> Result<(), String> {
    let host = host_page(&webview)?;
    close_surface(host.app_handle(), &state);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hosts() -> Vec<String> {
        vec!["sunnah.com".into()]
    }
    fn u(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn us_037_ac4_allowed_hosts_and_their_subdomains_pass() {
        // US-037-AC4
        assert!(allowed_url(&u("https://sunnah.com/bukhari:1"), &hosts()));
        assert!(allowed_url(&u("https://www.sunnah.com/"), &hosts()));
        assert!(allowed_url(&u("http://SUNNAH.com/x"), &hosts()));
    }

    #[test]
    fn us_037_ac4_other_hosts_look_alikes_and_schemes_are_refused() {
        // US-037-AC4
        assert!(!allowed_url(&u("https://example.com/"), &hosts()));
        assert!(!allowed_url(&u("https://notsunnah.com/"), &hosts()));
        assert!(!allowed_url(&u("https://sunnah.com.evil.test/"), &hosts()));
        assert!(!allowed_url(&u("file:///etc/passwd"), &hosts()));
        assert!(!allowed_url(&u("javascript:alert(1)"), &hosts()));
        assert!(!allowed_url(&u("https://sunnah.com/"), &[]));
        assert!(!allowed_url(&u("https://sunnah.com/"), &["".to_string()]));
    }

    #[test]
    fn us_037_ac4_empty_frames_may_load_but_not_other_documents() {
        // US-037-AC4
        assert!(allowed_navigation(&u("about:blank"), &hosts()));
        assert!(allowed_navigation(&u("about:srcdoc"), &hosts()));
        assert!(!allowed_navigation(&u("about:config"), &hosts()));
        assert!(!allowed_navigation(&u("data:text/html,<p>x</p>"), &hosts()));
        assert!(!allowed_navigation(&u("tauri://localhost/index.html"), &hosts()));
        assert!(!allowed_navigation(&u("https://ads.example.net/frame"), &hosts()));
    }
}
