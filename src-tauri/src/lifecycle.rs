//! Area J (session 9): the update check, the update install and quit handling. Pure decisions
//! live in `presenter_core::lifecycle`; this file holds the Tauri commands and window hooks.
//!
//! OS-specific (docs/PLATFORM.md): updates install in the app on Windows only (PRD 8.6,
//! US-046-AC7), decided with `cfg!(windows)` in `can_install`.

use presenter_core::lifecycle::{feed_fetch_error, feed_status_error, pubkey_configured, UPDATE_CHECK_TIMEOUT};
use presenter_core::windows::HOST_LABEL;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Runtime, Webview};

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

/// Whether updates install in the app on this platform (Windows only).
pub fn can_install() -> bool {
    cfg!(windows)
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

/// The running version (package.json's, through tauri.conf.json; US-044-AC2) and whether this
/// platform installs updates.
#[tauri::command]
pub fn update_info<R: Runtime>(webview: Webview<R>) -> Result<Value, String> {
    host_only(&webview)?;
    let version = webview.app_handle().package_info().version.to_string();
    Ok(json!({ "version": version, "canInstall": can_install() }))
}

/// The update feed's text. Host window only; off the main thread.
#[tauri::command(async)]
pub fn update_feed<R: Runtime>(webview: Webview<R>) -> Result<String, String> {
    host_only(&webview)?;
    let url = configured_feed(updater_config(webview.app_handle()).as_ref())?;
    fetch_feed(&url, true)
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

        // The app's own config carries the placeholder key: updates are not configured, and the
        // check fails without any request (docs/RELEASE.md).
        let conf: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let updater = &conf["plugins"]["updater"];
        assert_eq!(
            updater["endpoints"][0],
            "https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json"
        );
        assert!(configured_feed(Some(updater)).unwrap_err().starts_with("UPDATE-NOT-CONFIGURED"));
        assert!(configured_feed(None).unwrap_err().starts_with("UPDATE-NOT-CONFIGURED"));
        // With a key in the shape `tauri signer generate` writes (the updater project's public test key).
        let with_key = json!({
            "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEE0OUVGNDc0NkZBNkU2RDcKUldUWDVxWnZkUFNlcERHV2cyYno4bjZBclFuQk13Z1FLMWdlVm9zb3JjYkx6Y3VuRCtLSitjWWUK",
            "endpoints": [ok]
        });
        assert_eq!(configured_feed(Some(&with_key)).unwrap(), with_key["endpoints"][0].as_str().unwrap());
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
}
