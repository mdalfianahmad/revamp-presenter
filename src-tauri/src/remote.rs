//! Tablet displays (PRD area K, session 26): thin glue between the app and the tablet server in
//! `presenter_core::remote`. Commands `remote_apply` and `remote_status` (host window only), the
//! event `remote://status` to the host, the bundle's files from Tauri's asset resolver, and the
//! audience window's inner size at each publish. The server never starts by itself: only
//! `remote_apply` from the host window starts it.

use presenter_core::remote::announce::MdnsAnnouncer;
use presenter_core::remote::bundle::{BundleFile, BundleSource};
use presenter_core::remote::clock::SystemClock;
use presenter_core::remote::controller::{ControllerParts, Publisher, RemoteController};
use presenter_core::remote::net::SystemAddresses;
use presenter_core::remote::view::{stage_from_physical, Published, Stage};
use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use serde_json::Value;
use std::net::Ipv4Addr;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, Runtime, State, Webview};

/// Event carrying the remote status to the host window.
/// Must equal `REMOTE_STATUS_EVENT` in `src/platform/tauri.ts`.
pub const REMOTE_STATUS_EVENT: &str = "remote://status";

/// The server's controller, and the publisher the publish command hands states to (its own small
/// lock, so publishing never waits for turning tablet displays on or off).
pub struct RemoteState {
    controller: Mutex<RemoteController>,
    publisher: Publisher,
}

/// The app's web bundle through Tauri's asset resolver. In a release build the resolver holds the
/// embedded bundle and answers `index.html` for a name it does not have, so a file is served only
/// when the bundle has exactly that path. In a development build (and `cargo test`) the resolver
/// reads `dist/` itself, by exact path.
pub struct TauriBundle<R: Runtime> {
    app: AppHandle<R>,
}

impl<R: Runtime> TauriBundle<R> {
    pub fn new(app: AppHandle<R>) -> Self {
        TauriBundle { app }
    }
}

impl<R: Runtime> BundleSource for TauriBundle<R> {
    fn file(&self, path: &str) -> Option<BundleFile> {
        let resolver = self.app.asset_resolver();
        let key = format!("/{path}");
        let mut keys = resolver.iter().map(|(k, _)| k).peekable();
        if keys.peek().is_some() && !keys.any(|k| k == key) {
            return None;
        }
        resolver.get(path.to_string()).map(|a| BundleFile { bytes: a.bytes, mime: a.mime_type })
    }
}

fn host_only<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    if webview.label() == HOST_LABEL && webview.window().label() == HOST_LABEL {
        Ok(())
    } else {
        Err("REMOTE-DENIED: only the host window may turn tablet displays on or off".into())
    }
}

/// Create the (stopped) controller. Called once from `build_app`'s setup.
pub fn register<R: Runtime>(app: &tauri::App<R>) {
    let handle = app.handle().clone();
    let controller = RemoteController::new(ControllerParts {
        bundle: Arc::new(TauriBundle::new(app.handle().clone())),
        clock: Arc::new(SystemClock::new()),
        addresses: Arc::new(SystemAddresses),
        announcer: Box::new(MdnsAnnouncer::default()),
        build: app.package_info().version.to_string(),
        bind: Ipv4Addr::UNSPECIFIED,
        on_status: Arc::new(move |status| {
            let _ = handle.emit_to(HOST_LABEL, REMOTE_STATUS_EVENT, status.to_json());
        }),
    });
    app.manage(RemoteState { publisher: controller.publisher(), controller: Mutex::new(controller) });
}

/// The audience window's inner size in CSS pixels now, or None when there is no audience window.
fn audience_stage<R: Runtime>(app: &AppHandle<R>) -> Option<Stage> {
    stage_of(app.get_webview_window(AUDIENCE_LABEL))
}

fn stage_of<R: Runtime>(window: Option<tauri::WebviewWindow<R>>) -> Option<Stage> {
    let window = window?;
    let size = window.inner_size().ok()?;
    stage_from_physical(size.width, size.height, window.scale_factor().ok()?)
}

/// Hand a published presenting state to the tablet server (called by `presenting_publish`). Takes
/// one short lock and returns; the server turns it into events on its own thread.
pub fn published<R: Runtime>(app: &AppHandle<R>, state: &Value) {
    if let Some(remote) = app.try_state::<RemoteState>() {
        remote.publisher.publish(Published { state: Some(state.clone()), stage: audience_stage(app) });
    }
}

/// Turn tablet displays on or off, with the port and the name together. Host window only.
/// Rejects with `REMOTE-PORT` or `REMOTE-NAME` (nothing changed) when either breaks the rules.
#[tauri::command]
pub async fn remote_apply<R: Runtime>(webview: Webview<R>, state: State<'_, RemoteState>, enabled: bool, port: u32, name: String) -> Result<Value, String> {
    host_only(&webview)?;
    let mut controller = state.controller.lock().map_err(|e| format!("REMOTE-START: {e}"))?;
    controller.apply(enabled, port, &name).map(|s| s.to_json())
}

/// The remote status now. Host window only.
#[tauri::command]
pub fn remote_status<R: Runtime>(webview: Webview<R>, state: State<'_, RemoteState>) -> Result<Value, String> {
    host_only(&webview)?;
    let controller = state.controller.lock().map_err(|e| format!("REMOTE-START: {e}"))?;
    Ok(controller.status().to_json())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::{Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::time::{Duration, Instant};
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, MockRuntime, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::App;

    fn started_app() -> App<MockRuntime> {
        let mut app = crate::build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        app
    }

    fn invoke(app: &App<MockRuntime>, label: &str, cmd: &str, body: Value) -> Result<Value, Value> {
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

    fn free_port() -> u16 {
        let l = TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap();
        l.local_addr().unwrap().port()
    }

    /// The first `data:` event of `/stream` after `skip` events, as JSON.
    fn stream_events(port: u16, count: usize) -> Vec<Value> {
        let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        s.write_all(b"GET /stream HTTP/1.1\r\n\r\n").unwrap();
        s.set_read_timeout(Some(Duration::from_millis(100))).unwrap();
        let (mut text, start, mut buf) = (String::new(), Instant::now(), [0u8; 65536]);
        while start.elapsed() < Duration::from_secs(3) && text.matches("data: ").count() < count {
            if let Ok(n) = s.read(&mut buf) {
                text.push_str(&String::from_utf8_lossy(&buf[..n]));
            }
        }
        text.lines().filter_map(|l| l.strip_prefix("data: ")).map(|j| serde_json::from_str(j).unwrap()).collect()
    }

    fn remote_view_of(published: &Published) -> Value {
        serde_json::from_str(&presenter_core::remote::view::remote_view(published, "b").json).unwrap()
    }

    fn off(app: &App<MockRuntime>, port: u16) {
        invoke(app, HOST_LABEL, "remote_apply", json!({"enabled": false, "port": port, "name": "revamp"})).unwrap();
    }

    // US-050-AC1
    #[test]
    fn us_050_ac1_the_app_starts_with_tablet_displays_off_and_no_listening_socket() {
        let app = started_app();
        let status = invoke(&app, HOST_LABEL, "remote_status", json!({})).unwrap();
        assert_eq!(status["running"], json!(false));
        assert_eq!(status["clients"], json!(0));
        // Nothing in this app listens on the default port: it can still be bound here.
        assert!(TcpListener::bind((Ipv4Addr::UNSPECIFIED, 8317)).is_ok(), "the default port is free");
        // Publishing does not start anything.
        invoke(&app, HOST_LABEL, "presenting_publish", json!({"state": {"audience": "idle", "live": null, "keyboard": "on", "idleScreen": "revamp"}})).unwrap();
        assert_eq!(invoke(&app, HOST_LABEL, "remote_status", json!({})).unwrap()["running"], json!(false));
    }

    // US-050-AC8
    #[test]
    fn us_050_ac8_starting_and_stopping_is_refused_from_every_window_but_the_host() {
        let app = started_app();
        let port = free_port();
        for cmd in ["remote_apply", "remote_status"] {
            let denied = invoke(&app, AUDIENCE_LABEL, cmd, json!({"enabled": true, "port": port, "name": "revamp"}));
            assert!(denied.as_ref().unwrap_err().to_string().contains("REMOTE-DENIED"), "{cmd}: {denied:?}");
        }
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_err(), "nothing started");
        let on = invoke(&app, HOST_LABEL, "remote_apply", json!({"enabled": true, "port": port, "name": "revamp"})).unwrap();
        assert_eq!(on["running"], json!(true));
        // The audience window cannot stop it either.
        assert!(invoke(&app, AUDIENCE_LABEL, "remote_apply", json!({"enabled": false, "port": port, "name": "revamp"})).is_err());
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_ok(), "still running");
        off(&app, port);
        // The capabilities agree: the host may, the audience is granted nothing for it.
        let host: Value = serde_json::from_str(include_str!("../capabilities/host.json")).unwrap();
        let audience: Value = serde_json::from_str(include_str!("../capabilities/audience.json")).unwrap();
        let grants = |c: &Value| c["permissions"].as_array().unwrap().iter().filter_map(|p| p.as_str()).filter(|p| p.contains("remote")).map(String::from).collect::<Vec<_>>();
        assert_eq!(grants(&host), vec!["allow-remote-apply", "allow-remote-status"]);
        assert!(grants(&audience).is_empty());
    }

    // US-050-AC7
    #[test]
    fn us_050_ac7_a_port_in_use_reports_remote_port_and_both_windows_work_as_before() {
        let app = started_app();
        let blocker = TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap();
        let port = blocker.local_addr().unwrap().port();
        let status = invoke(&app, HOST_LABEL, "remote_apply", json!({"enabled": true, "port": port, "name": "revamp"})).unwrap();
        assert_eq!((status["running"].clone(), status["error"].clone(), status["port"].clone()), (json!(false), json!("REMOTE-PORT"), json!(port)));
        let live = json!({"audience": "live", "live": {"kind": "image", "payload": {"png": "data:image/png;base64,iVBORw0KGgo="}, "title": "T"}, "keyboard": "on", "idleScreen": "revamp"});
        invoke(&app, HOST_LABEL, "presenting_publish", json!({ "state": live })).expect("the host still publishes");
        assert_eq!(invoke(&app, AUDIENCE_LABEL, "presenting_get", json!({})).unwrap(), live, "the audience still gets it, unchanged");
        assert!(app.get_webview_window(AUDIENCE_LABEL).is_some() && app.get_webview_window(HOST_LABEL).is_some());
    }

    // US-051-AC7
    #[test]
    fn us_051_ac7_each_publish_carries_the_audience_windows_inner_size_or_null_without_one() {
        let app = started_app();
        let port = free_port();
        invoke(&app, HOST_LABEL, "remote_apply", json!({"enabled": true, "port": port, "name": "revamp"})).unwrap();
        invoke(&app, HOST_LABEL, "presenting_publish", json!({"state": {"n": 1}})).unwrap();
        // The mock runtime's window reports an inner size of 0 x 0 at scale 1: the stage is that size.
        let audience = app.get_webview_window(AUDIENCE_LABEL).unwrap();
        let size = audience.inner_size().unwrap();
        let expected = stage_from_physical(size.width, size.height, audience.scale_factor().unwrap()).unwrap();
        let events = stream_events(port, 1);
        assert_eq!(events[0]["view"], json!({"n": 1}));
        assert_eq!(events[0]["stage"], json!({"width": expected.width as u64, "height": expected.height as u64}));
        assert_eq!(events[0]["build"], json!(app.package_info().version.to_string()));
        // The audience window can be closed (US-036): with none, the stage is null. The mock
        // runtime never removes a destroyed window from the app, so the lookup's None is fed here.
        assert_eq!(stage_of::<MockRuntime>(None), None);
        let none = remote_view_of(&Published { state: Some(json!({"n": 2})), stage: stage_of::<MockRuntime>(None) });
        assert_eq!(none["stage"], Value::Null, "no audience window");
        off(&app, port);
    }

    // US-050-AC3
    #[test]
    fn us_050_ac3_the_bundle_files_come_from_the_apps_asset_resolver_and_nothing_else_is_answered() {
        let dist = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../dist");
        assert!(dist.join("remote.html").is_file(), "dist/remote.html exists: run `npm run build` first");
        let app = crate::build_app(mock_builder()).build(tauri::generate_context!()).expect("app builds");
        let bundle = TauriBundle::new(app.handle().clone());
        let page = bundle.file("remote.html").expect("the tablet page");
        assert_eq!(page.bytes, std::fs::read(dist.join("remote.html")).unwrap());
        assert!(page.mime.starts_with("text/html"), "{}", page.mime);
        let mut served = 0;
        for entry in std::fs::read_dir(dist.join("assets")).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            let f = bundle.file(&format!("assets/{name}")).unwrap_or_else(|| panic!("assets/{name}"));
            assert_eq!(f.bytes, std::fs::read(dist.join("assets").join(&name)).unwrap(), "{name}");
            served += 1;
        }
        assert!(served > 10);
        // A name the bundle lacks is answered by nothing, never by another page in its place.
        assert!(bundle.file("assets/missing.js").is_none());
        assert!(bundle.file("nope.html").is_none());
    }
}
