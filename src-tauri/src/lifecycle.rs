//! Area J (session 9): the update check, the update install and quit handling. Pure decisions
//! live in `presenter_core::lifecycle`; this file holds the Tauri commands and window hooks.
//!
//! OS-specific (docs/PLATFORM.md): updates install in the app on Windows and macOS (PRD 8.6,
//! US-046-AC7, amended 14 December 2026), decided from `std::env::consts::OS` in `can_install`.

use presenter_core::lifecycle::{feed_fetch_error, feed_status_error, host_close, presenting, pubkey_configured, HostClose, UPDATE_CHECK_TIMEOUT};
use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use serde_json::{json, Value};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::plugin::{Builder as PluginBuilder, TauriPlugin};
use tauri::{AppHandle, Emitter, Manager, Runtime, Webview, WindowEvent};
use tauri_plugin_updater::{Error as UpdaterError, Update, UpdaterExt};

/// Sent to the host page when its window is closed while the audience is live or black.
/// Must equal `QUIT_REQUESTED_EVENT` in `src/platform/tauri.ts`.
pub const QUIT_REQUESTED_EVENT: &str = "lifecycle://quit-requested";

/// How long the update download may take before it counts as failed (US-046-AC2).
pub const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(600);

/// The updater settings in tauri.conf.json (`plugins.updater`), if any.
fn updater_config<R: Runtime>(app: &AppHandle<R>) -> Option<Value> {
    app.config().plugins.0.get("updater").cloned()
}

/// The configured public key and first feed URL, or the `UPDATE-NOT-CONFIGURED` error.
pub fn configured_feed(updater: Option<&Value>) -> Result<String, String> {
    let updater = updater.ok_or("UPDATE-NOT-CONFIGURED: no plugins.updater in tauri.conf.json")?;
    let pubkey = updater.get("pubkey").and_then(Value::as_str).unwrap_or("");
    if !pubkey_configured(pubkey) {
        return Err("UPDATE-NOT-CONFIGURED: the updater public key is not set (docs/RELEASE.md)".into());
    }
    updater
        .get("endpoints")
        .and_then(Value::as_array)
        .and_then(|e| e.first())
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "UPDATE-NOT-CONFIGURED: no update feed URL".into())
}

/// Whether updates install in the app on the OS named `os` (`std::env::consts::OS`).
pub fn installs_in_app(os: &str) -> bool {
    matches!(os, "windows" | "macos")
}

/// Whether updates install in the app on this platform.
pub fn can_install() -> bool {
    installs_in_app(std::env::consts::OS)
}

fn host_only<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    if webview.label() != HOST_LABEL || webview.window().label() != HOST_LABEL {
        return Err("DENIED: only the host window may do this".into());
    }
    Ok(())
}

/// Fetch the feed's text: the check at start and "Check for updates" (US-045).
pub fn fetch_feed(url: &str, use_env_proxy: bool) -> Result<String, String> {
    let response = crate::fetch::fetch_page(url, UPDATE_CHECK_TIMEOUT, use_env_proxy).map_err(|e| feed_fetch_error(&e))?;
    if let Some(e) = feed_status_error(response.status) {
        return Err(e);
    }
    Ok(response.body)
}

/// The running version (package.json's, through tauri.conf.json; US-044-AC2), whether this
/// platform installs updates, and the key the updater looks up in the feed's `platforms`
/// (`{os}-{arch}`, for example `darwin-aarch64`; null where the updater knows none). The host
/// treats a feed with no entry for that key as "no update" (US-046-AC7).
#[tauri::command]
pub fn update_info<R: Runtime>(webview: Webview<R>) -> Result<Value, String> {
    host_only(&webview)?;
    let version = webview.app_handle().package_info().version.to_string();
    Ok(json!({ "version": version, "canInstall": can_install(), "target": tauri_plugin_updater::target() }))
}

/// The update feed's text. Host window only; off the main thread.
#[tauri::command(async)]
pub fn update_feed<R: Runtime>(webview: Webview<R>) -> Result<String, String> {
    host_only(&webview)?;
    let url = configured_feed(updater_config(webview.app_handle()).as_ref())?;
    fetch_feed(&url, true)
}

/// The last published presenting state (held in memory only; never written to disk).
pub fn presenting_now<R: Runtime>(app: &AppHandle<R>) -> Option<Value> {
    let snapshot = app.try_state::<crate::PresentingSnapshot>()?;
    let state = snapshot.0.lock().ok()?;
    state.clone()
}

/// The `audience` field of the last published presenting state.
pub fn audience_now<R: Runtime>(app: &AppHandle<R>) -> Option<String> {
    presenting_now(app)?.get("audience")?.as_str().map(str::to_string)
}

/// Why an install may not start now, if it may not: presenting (US-046-AC1), a platform that
/// does not install in the app (US-046-AC7), or no updater key in the app.
pub fn install_refusal<R: Runtime>(app: &AppHandle<R>) -> Option<String> {
    if presenting(audience_now(app).as_deref()) {
        return Some("UPDATE-BUSY: stop presenting to update".into());
    }
    if !can_install() {
        return Some("UPDATE-UNSUPPORTED: updates install in the app on Windows and macOS only".into());
    }
    if let Err(e) = configured_feed(updater_config(app).as_ref()) {
        return Some(e);
    }
    app.try_state::<UpdaterRegistered>().is_none().then(|| "UPDATE-NOT-CONFIGURED: the updater is not running in this build".into())
}

/// The updater's error as the host shows it: a signature that does not verify against the app's
/// public key is `UPDATE-SIGNATURE` (US-046-AC3); anything else is `UPDATE-DOWNLOAD` (US-046-AC2).
pub fn updater_error(e: &UpdaterError) -> String {
    match e {
        UpdaterError::Minisign(_)
        | UpdaterError::Base64(_)
        | UpdaterError::SignatureUtf8(_)
        | UpdaterError::SignedVersionMismatch { .. }
        | UpdaterError::MissingSignedVersion => format!("UPDATE-SIGNATURE: {e}"),
        _ => format!("UPDATE-DOWNLOAD: {e}"),
    }
}

/// Download the update and verify its signature; `progress` gets the bytes so far and the
/// total. Nothing is installed here: a file that fails is dropped (US-046-AC2, AC3).
pub async fn download_verified(update: &Update, mut progress: impl FnMut(u64, Option<u64>)) -> Result<Vec<u8>, String> {
    let mut downloaded = 0u64;
    update
        .download(
            |chunk, total| {
                downloaded += chunk as u64;
                progress(downloaded, total);
            },
            || {},
        )
        .await
        .map_err(|e| updater_error(&e))
}

/// Check, download, verify, install. On Windows the installer then replaces the app and starts
/// the new version (passive mode, `plugins.updater.windows.installMode`).
async fn install_update<R: Runtime>(app: &AppHandle<R>, progress: impl FnMut(u64, Option<u64>)) -> Result<(), String> {
    let download = |e: UpdaterError| updater_error(&e);
    let updater = app.updater_builder().timeout(DOWNLOAD_TIMEOUT).build().map_err(download)?;
    let update = updater
        .check()
        .await
        .map_err(download)?
        .ok_or("UPDATE-DOWNLOAD: the feed offers no newer version")?;
    let bytes = download_verified(&update, progress).await?;
    if let Some(refusal) = install_refusal(app) {
        return Err(refusal);
    }
    update.install(bytes).map_err(|e| updater_error(&e))?;
    app.restart()
}

/// "Install and restart" (US-046). Host window only.
#[tauri::command]
pub async fn update_install<R: Runtime>(webview: Webview<R>, on_progress: Channel<Value>) -> Result<(), String> {
    host_only(&webview)?;
    let app = webview.app_handle().clone();
    if let Some(refusal) = install_refusal(&app) {
        return Err(refusal);
    }
    install_update(&app, |downloaded, total| {
        let _ = on_progress.send(json!({ "downloaded": downloaded, "total": total }));
    })
    .await
}

/// Marks that the updater plugin is registered (`run` registers it with `updater_plugin`; test
/// builds do not, and `update_install` then refuses instead of reaching for it).
pub struct UpdaterRegistered;

/// The updater plugin, for `run` (production). It needs `plugins.updater` in the config, which
/// the test contexts do not have, so `build_app` does not register it.
pub fn updater_plugin<R: Runtime>() -> TauriPlugin<R, tauri_plugin_updater::Config> {
    tauri_plugin_updater::Builder::new().build()
}

/// Quit: the audience window closes with the app (US-047-AC1). Nothing is saved on the way out;
/// presenting state lives only in memory, so the next start is idle (US-047-AC6).
pub fn quit<R: Runtime>(app: &AppHandle<R>) {
    if let Some(audience) = app.get_webview_window(AUDIENCE_LABEL) {
        let _ = audience.destroy();
    }
    app.exit(0);
}

/// "Quit" in the host page's quit question (US-047-AC2). Host window only.
#[tauri::command]
pub fn app_quit<R: Runtime>(webview: Webview<R>) -> Result<(), String> {
    host_only(&webview)?;
    quit(webview.app_handle());
    Ok(())
}

/// Area J's window hooks: closing the host window quits while idle, and asks the host page first
/// while the audience is live or black (US-047-AC1, AC2).
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    PluginBuilder::new("lifecycle")
        .on_window_ready(|window| {
            if window.label() != HOST_LABEL {
                return;
            }
            let app = window.app_handle().clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    match host_close(audience_now(&app).as_deref()) {
                        HostClose::Quit => quit(&app),
                        HostClose::Confirm => {
                            let _ = app.emit_to(HOST_LABEL, QUIT_REQUESTED_EVENT, ());
                        }
                    }
                }
            });
        })
        .build()
}

/// One running app (US-047, a manual criterion): a second start hands over to the first, which shows and focuses
/// its host window, and exits without opening any window. Registered in `run` only: on Linux it
/// uses the session bus, and test processes must not hand over to each other.
pub fn single_instance<R: Runtime>() -> TauriPlugin<R> {
    tauri_plugin_single_instance::init(|app, _argv, _cwd| {
        if let Some(host) = app.get_webview_window(HOST_LABEL) {
            let _ = host.unminimize();
            let _ = host.show();
            let _ = host.set_focus();
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    /// A local server that answers each connection with `status` and `body` (no network).
    fn serve(status: u16, body: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for mut s in listener.incoming().flatten() {
                let mut buf = [0u8; 2048];
                let _ = s.read(&mut buf);
                let head = format!("HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                let _ = s.write_all(head.as_bytes());
                let _ = s.write_all(body.as_bytes());
            }
        });
        format!("http://{addr}/latest.json")
    }

    #[test]
    fn us_045_ac4_the_feed_request_reports_http_errors_offline_and_an_unset_key_with_update_codes() {
        // US-045-AC4
        let ok = serve(200, r#"{"version":"1.4.1"}"#);
        assert_eq!(fetch_feed(&ok, false).unwrap(), r#"{"version":"1.4.1"}"#);
        let missing = serve(404, "Not Found");
        assert_eq!(fetch_feed(&missing, false).unwrap_err(), "UPDATE-HTTP: status 404");
        // Nothing listens on this port any more: offline.
        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        let offline = fetch_feed(&format!("http://{closed}/latest.json"), false).unwrap_err();
        assert!(offline.starts_with("UPDATE-OFFLINE: "), "{offline}");

        // The app's own config carries Alfian's public key (docs/RELEASE.md step 2, set 4 December
        // 2026): updates are configured and the check goes to the release feed.
        let conf: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let updater = &conf["plugins"]["updater"];
        assert_eq!(
            updater["endpoints"][0],
            "https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json"
        );
        assert_eq!(configured_feed(Some(updater)).unwrap(), updater["endpoints"][0].as_str().unwrap());
        // The documented placeholder key still means not configured, and the check fails without
        // any request.
        let placeholder = json!({ "pubkey": "CONTENT FROM PUBLICKEY.PEM", "endpoints": [ok] });
        assert!(configured_feed(Some(&placeholder)).unwrap_err().starts_with("UPDATE-NOT-CONFIGURED"));
        assert!(configured_feed(None).unwrap_err().starts_with("UPDATE-NOT-CONFIGURED"));
        // With a key in the shape `tauri signer generate` writes (the updater project's public test key).
        let with_key = json!({
            "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEE0OUVGNDc0NkZBNkU2RDcKUldUWDVxWnZkUFNlcERHV2cyYno4bjZBclFuQk13Z1FLMWdlVm9zb3JjYkx6Y3VuRCtLSitjWWUK",
            "endpoints": [ok]
        });
        assert_eq!(configured_feed(Some(&with_key)).unwrap(), with_key["endpoints"][0].as_str().unwrap());
    }

    #[test]
    fn us_046_ac7_updates_install_in_the_app_on_macos_as_on_windows() {
        // US-046-AC7
        assert!(installs_in_app("macos"), "macOS installs updates in the app (amended 14 December 2026)");
        assert!(installs_in_app("windows"));
        assert!(!installs_in_app("linux"), "Linux builds are for CI only");
        assert_eq!(can_install(), installs_in_app(std::env::consts::OS));
    }

    #[test]
    fn us_046_ac7_update_info_names_the_updater_platform_key() {
        // US-046-AC7
        use tauri::ipc::{CallbackFn, InvokeBody};
        use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
        use tauri::webview::InvokeRequest;
        let mut app = crate::build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        let webview = app.get_webview_window(HOST_LABEL).expect("host exists");
        let answer = get_ipc_response(
            &webview,
            InvokeRequest {
                cmd: "update_info".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: InvokeBody::Json(json!({})),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|r| r.deserialize::<Value>().unwrap())
        .expect("the host gets an answer");
        // The key the updater looks up in latest.json's platforms (`{os}-{arch}`), e.g.
        // `darwin-aarch64` on an Apple Silicon Mac, `windows-x86_64` on Windows.
        assert_eq!(answer["target"], json!(tauri_plugin_updater::target()));
        if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
            assert_eq!(answer["target"], "linux-x86_64");
        }
    }

    #[test]
    fn us_045_ac8_update_info_answers_the_running_version_and_only_to_the_host() {
        // US-045-AC8
        use tauri::ipc::{CallbackFn, InvokeBody};
        use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
        use tauri::webview::InvokeRequest;
        let mut app = crate::build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        let ask = |label: &str| {
            let webview = app.get_webview_window(label).expect("window exists");
            get_ipc_response(
                &webview,
                InvokeRequest {
                    cmd: "update_info".into(),
                    callback: CallbackFn(0),
                    error: CallbackFn(1),
                    url: "tauri://localhost".parse().unwrap(),
                    body: InvokeBody::Json(json!({})),
                    headers: Default::default(),
                    invoke_key: INVOKE_KEY.to_string(),
                },
            )
            .map(|r| r.deserialize::<Value>().unwrap())
        };
        let answer = ask(HOST_LABEL).expect("the host gets an answer");
        assert_eq!(answer["version"], app.package_info().version.to_string());
        assert_eq!(answer["canInstall"], can_install());
        assert!(ask(presenter_core::windows::AUDIENCE_LABEL).is_err());
    }

    // Contract test for `tauri-plugin-updater` (US-004-AC6), with the updater project's own
    // published test vectors: a throwaway public key, and the signature of the payload `test`
    // for version 2.0.0. No key is generated or read here.
    const TEST_PUBLIC_KEY: &str = "untrusted comment: minisign public key: A49EF4746FA6E6D7\nRWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe";
    const TEST_SIGNATURE: &str = "untrusted comment: signature from tauri secret key\nRUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\ntrusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\nDDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==";

    fn b64(text: &str) -> String {
        const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = String::new();
        for c in text.as_bytes().chunks(3) {
            let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
            for i in 0..4 {
                out.push(if i <= c.len() { T[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
            }
        }
        out
    }

    /// A local server: `/latest.json` answers `feed`, `/pkg` answers `package` (raw HTTP bytes).
    fn update_server(feed: impl Fn(&str) -> String + Send + 'static, package: Vec<u8>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let base2 = base.clone();
        std::thread::spawn(move || {
            for mut s in listener.incoming().flatten() {
                let mut buf = [0u8; 4096];
                let n = s.read(&mut buf).unwrap_or(0);
                let request = String::from_utf8_lossy(&buf[..n]).to_string();
                if request.starts_with("GET /latest.json") {
                    let body = feed(&base2);
                    let _ = s.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes());
                } else {
                    let _ = s.write_all(&package);
                }
            }
        });
        format!("{base}/latest.json")
    }

    fn package(status: &str, body: &[u8], claimed_length: usize) -> Vec<u8> {
        let mut r = format!("HTTP/1.1 {status}\r\nContent-Type: application/octet-stream\r\nContent-Length: {claimed_length}\r\nConnection: close\r\n\r\n").into_bytes();
        r.extend_from_slice(body);
        r
    }

    fn feed_json(version: &'static str) -> impl Fn(&str) -> String {
        move |base| {
            json!({
                "version": version,
                "notes": "test",
                "pub_date": "2026-12-01T08:00:00Z",
                "platforms": { "windows-x86_64": { "url": format!("{base}/pkg"), "signature": b64(TEST_SIGNATURE) } }
            })
            .to_string()
        }
    }

    /// The app with the updater configured (test key, local feed), as the lifecycle plugin sets it up.
    fn update_for(feed_url: &str) -> Result<Option<Update>, String> {
        use tauri::test::{mock_builder, mock_context, noop_assets};
        let mut context = mock_context(noop_assets());
        context.config_mut().plugins.0.insert("updater".into(), json!({ "pubkey": b64(TEST_PUBLIC_KEY), "endpoints": [feed_url] }));
        let mut app = crate::build_app(mock_builder())
            .plugin(updater_plugin())
            .manage(UpdaterRegistered)
            .build(context)
            .expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        assert!(app.package_info().version < "2.0.0".parse().unwrap(), "the mock app runs a version below the test release");
        let updater = app.updater_builder().target("windows-x86_64").no_proxy().build().map_err(|e| updater_error(&e))?;
        tauri::async_runtime::block_on(updater.check()).map_err(|e| updater_error(&e))
    }

    fn download(update: &Update) -> (Result<Vec<u8>, String>, Vec<(u64, Option<u64>)>) {
        let mut seen = Vec::new();
        let r = tauri::async_runtime::block_on(download_verified(update, |d, t| seen.push((d, t))));
        (r, seen)
    }

    #[test]
    fn us_046_ac3_a_file_whose_signature_does_not_verify_is_refused_with_update_signature() {
        // US-046-AC3
        // The genuine file verifies: the check and download work end to end.
        let good = update_for(&update_server(feed_json("2.0.0"), package("200 OK", b"test", 4))).unwrap().expect("2.0.0 is offered");
        assert_eq!(good.version, "2.0.0");
        let (bytes, _) = download(&good);
        assert_eq!(bytes.unwrap(), b"test");
        // A changed file: refused, nothing handed on to install.
        let tampered = update_for(&update_server(feed_json("2.0.0"), package("200 OK", b"tampered", 8))).unwrap().unwrap();
        let (r, _) = download(&tampered);
        assert!(r.as_ref().unwrap_err().starts_with("UPDATE-SIGNATURE: "), "{r:?}");
        // The genuine file announced as another version (a replayed signature): refused.
        let replayed = update_for(&update_server(feed_json("2.0.1"), package("200 OK", b"test", 4))).unwrap().unwrap();
        let (r, _) = download(&replayed);
        assert!(r.as_ref().unwrap_err().starts_with("UPDATE-SIGNATURE: "), "{r:?}");
        // `install` checks again before it runs anything.
        let e = good.install(b"tampered").unwrap_err();
        assert!(updater_error(&e).starts_with("UPDATE-SIGNATURE: "), "{e}");
    }

    #[test]
    fn us_046_ac2_progress_is_reported_and_a_failed_or_cut_off_download_is_update_download() {
        // US-046-AC2
        let good = update_for(&update_server(feed_json("2.0.0"), package("200 OK", b"test", 4))).unwrap().unwrap();
        let (r, seen) = download(&good);
        assert!(r.is_ok());
        assert_eq!(seen.last(), Some(&(4, Some(4))));
        for failing in [package("500 Internal Server Error", b"", 0), package("200 OK", b"te", 4)] {
            let update = update_for(&update_server(feed_json("2.0.0"), failing)).unwrap().unwrap();
            let (r, _) = download(&update);
            assert!(r.as_ref().unwrap_err().starts_with("UPDATE-DOWNLOAD: "), "{r:?}");
        }
        // No server: the check itself fails, as a download failure, and nothing changes.
        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        let failed = update_for(&format!("http://{closed}/latest.json")).err().expect("the check fails");
        assert!(failed.starts_with("UPDATE-DOWNLOAD: "), "{failed}");
    }

    #[test]
    fn us_046_ac1_no_install_starts_while_live_or_black() {
        // US-046-AC1
        use tauri::test::{mock_builder, mock_context, noop_assets};
        let mut app = crate::build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        let set = |audience: &str| *app.state::<crate::PresentingSnapshot>().0.lock().unwrap() = Some(json!({ "audience": audience }));
        for audience in ["live", "black"] {
            set(audience);
            assert_eq!(install_refusal(app.handle()).as_deref(), Some("UPDATE-BUSY: stop presenting to update"), "{audience}");
        }
        set("idle");
        let idle = install_refusal(app.handle()).unwrap();
        assert!(!idle.starts_with("UPDATE-BUSY"), "{idle}");
        assert!(idle.starts_with(if can_install() { "UPDATE-NOT-CONFIGURED" } else { "UPDATE-UNSUPPORTED" }), "{idle}");
    }
}
