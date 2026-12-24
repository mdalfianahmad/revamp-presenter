//! Tablet displays (PRD area K, session 26): thin glue between the app and the tablet server in
//! `presenter_core::remote`. Commands `remote_apply` and `remote_status` (host window only), the
//! event `remote://status` to the host, the bundle's files from Tauri's asset resolver, and the
//! audience window's inner size at each publish. The server never starts by itself: only
//! `remote_apply` from the host window starts it.

use presenter_core::cache::Cache;
use presenter_core::remote::announce::MdnsAnnouncer;
use presenter_core::remote::bundle::{BundleFile, BundleSource};
use presenter_core::remote::clock::SystemClock;
use presenter_core::remote::controller::{ControllerParts, Publisher, RemoteController};
use presenter_core::remote::images::{CachedFetcher, ImageFetcher};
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

/// How the laptop fetches a slide image from the web for tablets (S29-slides): its offline cache
/// first (the same folder as `cache.rs`, US-043), else the same image fetch "Prepare for offline"
/// uses, and what it fetched is saved there. Runs only while tablet displays are on, on the
/// server's own fetch threads, for addresses the host published.
pub fn image_fetcher(cache_dir: std::path::PathBuf) -> Arc<dyn ImageFetcher> {
    Arc::new(CachedFetcher {
        cache: Cache::new(cache_dir),
        network: |url: &str| crate::cache::fetch_image(url, crate::fetch::FETCH_TIMEOUT, true).map(|f| (f.content_type, f.bytes)),
    })
}

/// Create the (stopped) controller. Called once from `build_app`'s setup.
pub fn register<R: Runtime>(app: &tauri::App<R>) {
    let handle = app.handle().clone();
    let mut controller = RemoteController::new(ControllerParts {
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
    if let Ok(data) = app.path().app_data_dir() {
        controller.set_image_fetcher(image_fetcher(data.join(crate::cache::CACHE_DIR)));
    }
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
/// the state over (never copies it), takes one short lock and returns; the server turns it into
/// events on its own thread. With tablet displays off nothing else happens: the state is only kept
/// for when they are turned on, and the audience window is not looked up (S29-freeze).
pub fn published<R: Runtime>(app: &AppHandle<R>, state: impl IntoState) {
    if let Some(remote) = app.try_state::<RemoteState>() {
        let stage = if remote.publisher.running() { audience_stage(app) } else { None };
        remote.publisher.publish(Published { state: Some(state.into_state()), stage });
    }
}

/// As `published`, for a state that keeps what the one before it had (S33-lag).
pub fn published_step<R: Runtime>(app: &AppHandle<R>, state: Value, kept: Vec<String>) {
    if let Some(remote) = app.try_state::<RemoteState>() {
        let stage = if remote.publisher.running() { audience_stage(app) } else { None };
        remote.publisher.publish_step(state, kept, stage);
    }
}

/// A state the hook can take: an owned one is taken over as it is (the app's publish command); a
/// borrowed one is copied (kept so callers that hold a reference, such as tests, still work).
pub trait IntoState {
    fn into_state(self) -> Value;
}

impl IntoState for Value {
    fn into_state(self) -> Value {
        self
    }
}

impl IntoState for &Value {
    fn into_state(self) -> Value {
        self.clone()
    }
}

/// Turn tablet displays on or off, with the port and the name together. Host window only.
/// Rejects with `REMOTE-PORT` or `REMOTE-NAME` (nothing changed) when either breaks the rules.
#[tauri::command]
pub async fn remote_apply<R: Runtime>(webview: Webview<R>, state: State<'_, RemoteState>, enabled: bool, port: u32, name: String) -> Result<Value, String> {
    host_only(&webview)?;
    // Read before the lock (S30): off the main thread a window getter waits for the main thread,
    // which may itself be waiting for `controller` in `remote_status`.
    let stage = if enabled { audience_stage(webview.app_handle()) } else { None };
    // Never call a window getter, `run_on_main_thread`, or anything else that waits for the main
    // thread while holding `controller` (or the publisher's lock): `remote_status` takes
    // `controller` on the main thread, so that wait never ends and the app hangs (S30).
    let mut controller = state.controller.lock().map_err(|e| format!("REMOTE-START: {e}"))?;
    if enabled {
        // The hook skips the audience window's size while off; the kept state gets it now.
        state.publisher.set_stage_if_stopped(stage);
    }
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

    /// App-side wiring only (not criterion evidence): a publish reaches `/stream` with the app's
    /// build. The stage at each publish is proven on the real runtime in
    /// `tests/us_051_stage_real_window.rs`, through the real audience window lookup.
    #[test]
    fn a_publish_reaches_the_stream_with_the_apps_build() {
        let app = started_app();
        let port = free_port();
        invoke(&app, HOST_LABEL, "remote_apply", json!({"enabled": true, "port": port, "name": "revamp"})).unwrap();
        invoke(&app, HOST_LABEL, "presenting_publish", json!({"state": {"n": 1}})).unwrap();
        let events = stream_events(port, 1);
        assert_eq!(events[0]["view"], json!({"n": 1}));
        assert_eq!(events[0]["build"], json!(app.package_info().version.to_string()));
        off(&app, port);
    }

    // S29-freeze: with tablet displays off the publish hook copies nothing, looks nothing up and
    // starts nothing: its time does not grow with the state's size (a measured ceiling, a third of
    // one copy of the state on this machine). The state handed over while off is still the first
    // event once tablet displays are turned on.
    #[test]
    fn s29_freeze_with_tablet_displays_off_the_publish_hook_does_no_tablet_work() {
        let app = started_app();
        let big = (0..4).map(|i| format!("data:image/png;base64,{}", ["QUJD", "REVG", "R0hJ", "SktM"][i].repeat(2 << 20))).collect::<Vec<_>>();
        let state = |page: usize| json!({"audience": "live", "live": {"kind": "pdf", "payload": {"slot": "remind", "pageCount": 4, "page": page, "pages": big}, "title": "P"}, "keyboard": "on", "idleScreen": "revamp"});
        let copy = {
            let s = state(1);
            let t = Instant::now();
            let c = s.clone();
            let d = t.elapsed();
            drop(c);
            d
        };
        let mut took = Vec::new();
        for page in 1..=4 {
            let owned = state(page);
            let t = Instant::now();
            published(app.handle(), owned);
            took.push(t.elapsed());
        }
        took.sort();
        assert!(took[took.len() / 2] < copy / 3, "publish hook with tablets off took {took:?}; one copy of the state takes {copy:?}");
        assert_eq!(invoke(&app, HOST_LABEL, "remote_status", json!({})).unwrap()["running"], json!(false), "nothing started");
        let port = free_port();
        invoke(&app, HOST_LABEL, "remote_apply", json!({"enabled": true, "port": port, "name": "revamp"})).unwrap();
        let first = stream_events(port, 1);
        assert_eq!(first[0]["view"]["live"]["payload"]["page"], json!(4), "the last state published while off");
        off(&app, port);
    }

    // S29-slides: the app's tablet server fetches a slide image from the web through the image
    // fetch of the offline cache, saves it in that cache, and serves it at /asset/<id>.
    #[test]
    fn s29_slides_the_app_serves_a_web_slide_image_to_tablets_and_saves_it_in_the_offline_cache() {
        let image: Vec<u8> = (0..=255u8).rev().collect();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let body = image.clone();
        std::thread::spawn(move || {
            for s in listener.incoming() {
                let Ok(mut s) = s else { continue };
                let mut buf = [0u8; 4096];
                let _ = s.read(&mut buf);
                let _ = s.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).as_bytes());
                let _ = s.write_all(&body);
            }
        });
        let app = started_app();
        let url = format!("http://{addr}/s29/slide.jpg?format=1500w");
        let port = free_port();
        invoke(&app, HOST_LABEL, "remote_apply", json!({"enabled": true, "port": port, "name": "revamp"})).unwrap();
        published(app.handle(), json!({"audience": "live", "live": {"kind": "slides", "payload": {"images": [url], "index": 0}, "title": "S"}, "keyboard": "on", "idleScreen": "revamp"}));
        let events = stream_events(port, 1);
        let path = events[0]["view"]["live"]["payload"]["images"][0].as_str().unwrap().to_string();
        assert_eq!(path, format!("/asset/{}", presenter_core::cache::sha256_hex(url.as_bytes())));
        let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        s.write_all(format!("GET {path} HTTP/1.1\r\n\r\n").as_bytes()).unwrap();
        let mut raw = Vec::new();
        s.read_to_end(&mut raw).unwrap();
        let end = raw.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        let head = String::from_utf8_lossy(&raw[..end]).to_string();
        assert!(head.starts_with("HTTP/1.1 200"), "{head}");
        assert!(head.contains("Content-Type: image/jpeg"), "{head}");
        assert_eq!(&raw[end + 4..], &image[..]);
        let cache = app.state::<Cache>();
        assert_eq!(cache.get_image(&url).unwrap().map(|i| i.bytes), Some(image), "saved in the offline cache");
        off(&app, port);
        let _ = std::fs::remove_file(cache.dir().join(presenter_core::cache::image_file_name(&url)));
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
