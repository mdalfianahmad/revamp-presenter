//! Commands for the offline cache (US-042, US-043). Thin: the files are in `core::cache`.
//! All seven commands are granted to the host window only (capabilities/host.json) and refused
//! here for any other window.
//!
//! Pages are fetched by `page_fetch` (session 5) and stored with `cache_page_put`, which stamps the
//! record with the fetch date (the command layer is the clock boundary, as in `pdf_save`). Images are
//! fetched AND stored by `cache_image_fetch`, so the bytes of a slide never cross the IPC bridge
//! on the way in; `cache_image_get` answers the stored file raw (content type, a newline, the bytes).

use crate::fetch::{check_scheme, FETCH_TIMEOUT};
use presenter_core::cache::{page_record, state_record, Cache, StoredImage};
use presenter_core::pdf_store::iso_utc;
use presenter_core::windows::HOST_LABEL;
use serde_json::{json, Value};
use std::time::Duration;
use tauri::ipc::Response;
use tauri::{Manager, Runtime, State, Webview};

/// The most bytes one image may have; a larger answer is a failure, not a partial copy.
pub const IMAGE_MAX_BYTES: u64 = 40 * 1024 * 1024;
/// The folder under app data where the cache lives.
pub const CACHE_DIR: &str = "offline-cache";

fn host_only<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    if webview.label() == HOST_LABEL && webview.window().label() == HOST_LABEL {
        Ok(())
    } else {
        Err("DENIED: only the host window may use this command".into())
    }
}

/// The cache lives in `<app data>/offline-cache`; leftovers of a killed write are removed at start.
pub fn register<R: Runtime>(app: &tauri::App<R>) -> Result<(), Box<dyn std::error::Error>> {
    let cache = Cache::new(app.path().app_data_dir()?.join(CACHE_DIR));
    cache.sweep_temp();
    app.manage(cache);
    Ok(())
}

/// What a fetched image is: its content type and bytes.
#[derive(Debug, PartialEq, Eq)]
pub struct FetchedImage {
    pub content_type: String,
    pub bytes: Vec<u8>,
}

/// GET an image. Errors start with the code the host shows: `PAGE-URL-SCHEME`,
/// `PAGE-FETCH-TIMEOUT`, `PAGE-OFFLINE`, `PAGE-404`, `PAGE-HTTP` (any other status).
pub fn fetch_image(url: &str, timeout: Duration, use_env_proxy: bool) -> Result<FetchedImage, String> {
    fetch_image_with_limit(url, timeout, use_env_proxy, IMAGE_MAX_BYTES)
}

pub fn fetch_image_with_limit(url: &str, timeout: Duration, use_env_proxy: bool, limit: u64) -> Result<FetchedImage, String> {
    check_scheme(url)?;
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .http_status_as_error(false)
        .user_agent(concat!("RevampPresenter/", env!("CARGO_PKG_VERSION")))
        .proxy(if use_env_proxy { ureq::Proxy::try_from_env() } else { None })
        .tls_config(ureq::tls::TlsConfig::builder().root_certs(ureq::tls::RootCerts::PlatformVerifier).build())
        .build();
    let agent: ureq::Agent = config.into();
    let mut response = agent.get(url).call().map_err(map_error)?;
    let status = response.status().as_u16();
    if status == 404 {
        return Err("PAGE-404: the image was not found".into());
    }
    if !(200..300).contains(&status) {
        return Err(format!("PAGE-HTTP: the image request answered {status}"));
    }
    let content_type = response.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let bytes = response.body_mut().with_config().limit(limit).read_to_vec().map_err(|e| match e {
        ureq::Error::BodyExceedsLimit(_) => "PAGE-HTTP: the image is larger than the limit".to_string(),
        other => map_error(other),
    })?;
    Ok(FetchedImage { content_type, bytes })
}

fn map_error(e: ureq::Error) -> String {
    match e {
        ureq::Error::Timeout(_) => "PAGE-FETCH-TIMEOUT: no complete answer within the time limit".into(),
        ureq::Error::Io(io) if io.kind() == std::io::ErrorKind::TimedOut => "PAGE-FETCH-TIMEOUT: no complete answer within the time limit".into(),
        other => format!("PAGE-OFFLINE: {other}"),
    }
}

#[tauri::command]
pub fn cache_page_get<R: Runtime>(webview: Webview<R>, cache: State<'_, Cache>, url: String) -> Result<Option<String>, String> {
    host_only(&webview)?;
    cache.get_page(&url).map_err(|e| e.to_string())
}

/// The date and time now, ISO 8601 UTC. The command layer is the clock boundary for the native side.
fn now_iso() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    iso_utc(secs)
}

/// Store `body` (JSON text from the page code) for `url`, stamped with the fetch date. Answers the date.
#[tauri::command]
pub fn cache_page_put<R: Runtime>(webview: Webview<R>, cache: State<'_, Cache>, url: String, body: String) -> Result<Value, String> {
    host_only(&webview)?;
    let fetched_at = now_iso();
    let record = page_record(&url, &fetched_at, &body).map_err(|e| e.to_string())?;
    cache.put_page(&url, &record).map_err(|e| e.to_string())?;
    Ok(json!({ "fetchedAt": fetched_at }))
}

/// The stored image file raw (`<content type>\n<bytes>`), or an empty body when there is none.
#[tauri::command]
pub fn cache_image_get<R: Runtime>(webview: Webview<R>, cache: State<'_, Cache>, url: String) -> Result<Response, String> {
    host_only(&webview)?;
    let found = cache.get_image(&url).map_err(|e| e.to_string())?;
    Ok(Response::new(match found {
        Some(StoredImage { content_type, bytes }) => [content_type.as_bytes(), b"\n", &bytes].concat(),
        None => Vec::new(),
    }))
}

/// Fetch an image and store it (temporary file, then rename). Runs off the main thread.
#[tauri::command(async)]
pub fn cache_image_fetch<R: Runtime>(webview: Webview<R>, cache: State<'_, Cache>, url: String) -> Result<Value, String> {
    host_only(&webview)?;
    let image = fetch_image(&url, FETCH_TIMEOUT, true)?;
    cache.put_image(&url, &image.content_type, &image.bytes).map_err(|e| e.to_string())?;
    Ok(json!({ "contentType": image.content_type, "bytes": image.bytes.len() }))
}

#[tauri::command]
pub fn cache_stats<R: Runtime>(webview: Webview<R>, cache: State<'_, Cache>) -> Result<Value, String> {
    host_only(&webview)?;
    let s = cache.stats();
    Ok(json!({ "pages": s.pages, "images": s.images, "bytes": s.bytes }))
}

#[tauri::command]
pub fn cache_state_get<R: Runtime>(webview: Webview<R>, cache: State<'_, Cache>) -> Result<Option<String>, String> {
    host_only(&webview)?;
    cache.get_state().map_err(|e| e.to_string())
}

/// Store the "last prepared" body (JSON text), stamped with the date and time. Answers the stamp.
#[tauri::command]
pub fn cache_state_put<R: Runtime>(webview: Webview<R>, cache: State<'_, Cache>, body: String) -> Result<Value, String> {
    host_only(&webview)?;
    let prepared_at = now_iso();
    let record = state_record(&prepared_at, &body).map_err(|e| e.to_string())?;
    cache.put_state(&record).map_err(|e| e.to_string())?;
    Ok(json!({ "preparedAt": prepared_at }))
}

#[cfg(test)]
mod tests {
    // Image fetch against a local server (the `ureq` contract is in `fetch.rs`), the refusals for
    // the audience window, and the cache folder's place under app data. Nothing writes into the
    // real app-data folder.
    use super::*;
    use crate::build_app;
    use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::thread;
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::App;

    fn server(reply: Vec<u8>) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let hits = Arc::new(AtomicUsize::new(0));
        let counter = hits.clone();
        thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut s) = stream else { continue };
                counter.fetch_add(1, Ordering::SeqCst);
                let mut buf = [0u8; 4096];
                let _ = s.read(&mut buf);
                let _ = s.write_all(&reply);
            }
        });
        (format!("127.0.0.1:{port}"), hits)
    }

    fn reply(status: &str, content_type: &str, body: &[u8]) -> Vec<u8> {
        let mut r = format!("HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).into_bytes();
        r.extend_from_slice(body);
        r
    }

    #[test]
    fn us_042_ac1_an_image_is_fetched_with_its_content_type_and_exact_bytes() {
        // US-042-AC1
        let body: Vec<u8> = (0..=255u8).collect();
        let (addr, hits) = server(reply("200 OK", "image/png", &body));
        let got = fetch_image(&format!("http://{addr}/s.png?format=1500w"), FETCH_TIMEOUT, false).expect("fetch works");
        assert_eq!(got, FetchedImage { content_type: "image/png".into(), bytes: body });
        assert_eq!(hits.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn us_042_ac4_an_image_that_is_not_found_or_fails_reports_a_code() {
        // US-042-AC4
        let (addr, _) = server(reply("404 Not Found", "text/html", b"nope"));
        assert!(fetch_image(&format!("http://{addr}/x.png"), FETCH_TIMEOUT, false).unwrap_err().starts_with("PAGE-404"));
        let (addr, _) = server(reply("503 Service Unavailable", "text/html", b"busy"));
        assert!(fetch_image(&format!("http://{addr}/x.png"), FETCH_TIMEOUT, false).unwrap_err().starts_with("PAGE-HTTP"));
    }

    #[test]
    fn us_042_ac8_no_server_is_reported_as_offline() {
        // US-042-AC8
        let port = {
            let l = TcpListener::bind("127.0.0.1:0").unwrap();
            l.local_addr().unwrap().port()
        };
        let e = fetch_image(&format!("http://127.0.0.1:{port}/x.png"), FETCH_TIMEOUT, false).unwrap_err();
        assert!(e.starts_with("PAGE-OFFLINE"), "{e}");
    }

    #[test]
    fn us_042_ac1_another_scheme_is_refused_and_no_request_is_made() {
        // US-042-AC1
        let (addr, hits) = server(reply("200 OK", "image/png", b"x"));
        for bad in [format!("ftp://{addr}/x.png"), format!("file://{addr}/x.png"), "javascript:1".to_string()] {
            assert!(fetch_image(&bad, FETCH_TIMEOUT, false).unwrap_err().starts_with("PAGE-URL-SCHEME"), "{bad}");
        }
        thread::sleep(Duration::from_millis(200));
        assert_eq!(hits.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn us_042_ac3_an_image_over_the_size_limit_is_a_failure_not_a_partial_copy() {
        // US-042-AC3: the limit is the one constant; a body past it is not kept as a partial copy.
        assert!(IMAGE_MAX_BYTES >= 10 * 1024 * 1024);
        let big = vec![7u8; 2048];
        let (addr, _) = server(reply("200 OK", "image/png", &big));
        let e = fetch_image_with_limit(&format!("http://{addr}/x.png"), FETCH_TIMEOUT, false, 1024).unwrap_err();
        assert!(e.starts_with("PAGE-HTTP"), "{e}");
    }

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
        .map(|r| r.deserialize::<Value>().unwrap_or(Value::Null))
    }

    #[test]
    fn us_042_ac1_the_audience_window_cannot_use_the_cache_commands() {
        // US-042-AC1: no request reaches the server either.
        let (addr, hits) = server(reply("200 OK", "image/png", b"x"));
        let app = started_app();
        let url = format!("http://{addr}/x.png");
        let cases = [
            ("cache_page_get", json!({ "url": url })),
            ("cache_page_put", json!({ "url": url, "body": "{}" })),
            ("cache_image_get", json!({ "url": url })),
            ("cache_image_fetch", json!({ "url": url })),
            ("cache_stats", json!({})),
            ("cache_state_get", json!({})),
            ("cache_state_put", json!({ "body": "{}" })),
        ];
        for (cmd, body) in cases {
            let denied = invoke(&app, AUDIENCE_LABEL, cmd, body).expect_err(cmd);
            assert!(denied.to_string().contains("DENIED"), "{cmd}: {denied}");
        }
        thread::sleep(Duration::from_millis(200));
        assert_eq!(hits.load(Ordering::SeqCst), 0, "no request was made");
    }

    #[test]
    fn us_042_ac1_the_cache_lives_in_the_offline_cache_folder_under_app_data() {
        // US-042-AC1
        let app = started_app();
        let cache = app.state::<Cache>();
        assert_eq!(cache.dir(), &app.path().app_data_dir().unwrap().join("offline-cache"));
        // The host may ask for the stats (a read; nothing is written).
        let stats = invoke(&app, HOST_LABEL, "cache_stats", json!({})).expect("host may read stats");
        assert!(stats["pages"].is_u64() && stats["images"].is_u64() && stats["bytes"].is_u64());
    }
}
