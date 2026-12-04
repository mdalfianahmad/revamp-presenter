//! Page fetching for resource pages (US-011). Pages are fetched here, on the native side, never
//! by a webview (US-011-AC1): revamp.sg sends no CORS header, and fetched HTML is only text to
//! the host page, which extracts and sanitises it (`src/pages/`).
//!
//! Only `http` and `https` URLs are fetched; anything else is refused before any connection is
//! made (US-011-AC6). A fetch gives up after 15 seconds (US-011-AC7). Errors start with the
//! code the host shows (`src/log/errors.ts`): `PAGE-URL-SCHEME`, `PAGE-FETCH-TIMEOUT`,
//! `PAGE-OFFLINE`. The host window only may use the command.

use presenter_core::windows::HOST_LABEL;
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{Runtime, Webview};

/// How long one page fetch may take, connection and body together (US-011-AC7).
pub const FETCH_TIMEOUT: Duration = Duration::from_secs(15);

/// What a fetch returns to the host page: the status, the content type and the body text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageResponse {
    pub status: u16,
    pub content_type: String,
    pub body: String,
}

/// `Ok` for an `http` or `https` URL, else the `PAGE-URL-SCHEME` error. Nothing is fetched here.
pub fn check_scheme(url: &str) -> Result<(), String> {
    let lower = url.get(..8).unwrap_or(url).to_ascii_lowercase();
    if lower.starts_with("https://") || lower.starts_with("http://") {
        Ok(())
    } else {
        Err("PAGE-URL-SCHEME: only http and https links are fetched".into())
    }
}

fn map_error(e: ureq::Error) -> String {
    match e {
        ureq::Error::Timeout(_) => "PAGE-FETCH-TIMEOUT: no complete answer within the time limit".into(),
        ureq::Error::Io(io) if io.kind() == std::io::ErrorKind::TimedOut => {
            "PAGE-FETCH-TIMEOUT: no complete answer within the time limit".into()
        }
        other => format!("PAGE-OFFLINE: {other}"),
    }
}

/// GET `url` and read the body as text. The scheme is checked first. `use_env_proxy` lets the
/// app honour `HTTPS_PROXY` / `NO_PROXY`; tests against a local server turn it off.
pub fn fetch_page(url: &str, timeout: Duration, use_env_proxy: bool) -> Result<PageResponse, String> {
    check_scheme(url)?;
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .http_status_as_error(false)
        .user_agent(concat!("RevampPresenter/", env!("CARGO_PKG_VERSION")))
        .proxy(if use_env_proxy { ureq::Proxy::try_from_env() } else { None })
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                .build(),
        )
        .build();
    let agent: ureq::Agent = config.into();
    let mut response = agent.get(url).call().map_err(map_error)?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let body = response.body_mut().read_to_string().map_err(map_error)?;
    Ok(PageResponse { status, content_type, body })
}

/// GET a resource page. Host window only. Runs off the main thread.
#[tauri::command(async)]
pub fn page_fetch<R: Runtime>(webview: Webview<R>, url: String) -> Result<Value, String> {
    if webview.label() != HOST_LABEL || webview.window().label() != HOST_LABEL {
        return Err("DENIED: only the host window may fetch pages".into());
    }
    let r = fetch_page(&url, FETCH_TIMEOUT, true)?;
    Ok(json!({ "status": r.status, "contentType": r.content_type, "body": r.body }))
}

#[cfg(test)]
mod tests {
    // Contract test for `ureq` (US-004-AC6): a real HTTP GET against a local server, its status,
    // content type and body; the timeout; and the scheme refusal before any connection.
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::thread;
    use std::time::Instant;

    /// A local server that answers every connection with `reply` (or never answers when None),
    /// and counts connections.
    fn server(reply: Option<&'static str>) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let hits = Arc::new(AtomicUsize::new(0));
        let counter = hits.clone();
        thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut s) = stream else { continue };
                counter.fetch_add(1, Ordering::SeqCst);
                match reply {
                    Some(text) => {
                        let mut buf = [0u8; 4096];
                        let _ = s.read(&mut buf);
                        let _ = s.write_all(text.as_bytes());
                    }
                    // Keep the connection open and silent, past the timeout.
                    None => {
                        thread::spawn(move || {
                            thread::sleep(Duration::from_secs(40));
                            drop(s);
                        });
                    }
                }
            }
        });
        (format!("127.0.0.1:{port}"), hits)
    }

    const OK_REPLY: &str = "HTTP/1.1 200 OK\r\nContent-Type: application/json;charset=utf-8\r\nContent-Length: 27\r\nConnection: close\r\n\r\n{\"mainContent\":\"<p>x</p>\"}\n";
    const NOT_FOUND: &str = "HTTP/1.1 404 Not Found\r\nContent-Type: text/html\r\nContent-Length: 9\r\nConnection: close\r\n\r\nnot found";

    #[test]
    fn us_011_ac1_the_native_side_fetches_status_content_type_and_body() {
        // US-011-AC1
        let (addr, hits) = server(Some(OK_REPLY));
        let r = fetch_page(&format!("http://{addr}/doa?format=json"), FETCH_TIMEOUT, false).expect("fetch works");
        assert_eq!(r.status, 200);
        assert_eq!(r.content_type, "application/json;charset=utf-8");
        assert_eq!(r.body, "{\"mainContent\":\"<p>x</p>\"}\n");
        assert_eq!(hits.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn us_011_ac1_an_error_status_is_returned_not_thrown() {
        // US-011-AC1 (the host decides what a 404 means, US-015-AC2)
        let (addr, _) = server(Some(NOT_FOUND));
        let r = fetch_page(&format!("http://{addr}/missing"), FETCH_TIMEOUT, false).expect("a 404 is a response");
        assert_eq!(r.status, 404);
        assert_eq!(r.body, "not found");
    }

    #[test]
    fn us_011_ac6_only_http_and_https_are_accepted() {
        // US-011-AC6
        assert_eq!(check_scheme("https://www.example.test/a"), Ok(()));
        assert_eq!(check_scheme("http://www.example.test/a"), Ok(()));
        assert_eq!(check_scheme("HTTPS://www.example.test/a"), Ok(()));
        for bad in ["file:///etc/passwd", "ftp://example.test/x", "javascript:alert(1)", "data:text/html,x", "about:blank", "example.test/a", "", "httpx://a", "https:/a"] {
            let e = check_scheme(bad).expect_err(bad);
            assert!(e.starts_with("PAGE-URL-SCHEME"), "{bad}: {e}");
        }
    }

    #[test]
    fn us_011_ac6_another_scheme_is_refused_and_no_request_is_made() {
        // US-011-AC6
        let (addr, hits) = server(Some(OK_REPLY));
        for bad in [format!("ftp://{addr}/x"), format!("file://{addr}/x"), format!("ws://{addr}/x")] {
            let e = fetch_page(&bad, FETCH_TIMEOUT, false).expect_err(&bad);
            assert!(e.starts_with("PAGE-URL-SCHEME"), "{bad}: {e}");
        }
        thread::sleep(Duration::from_millis(200));
        assert_eq!(hits.load(Ordering::SeqCst), 0, "no connection was made");
    }

    #[test]
    fn us_011_ac7_the_fetch_times_out_after_15_seconds() {
        // US-011-AC7
        assert_eq!(FETCH_TIMEOUT, Duration::from_secs(15));
        let (addr, hits) = server(None);
        let started = Instant::now();
        let e = fetch_page(&format!("http://{addr}/slow"), FETCH_TIMEOUT, false).expect_err("must time out");
        let took = started.elapsed();
        assert!(e.starts_with("PAGE-FETCH-TIMEOUT"), "{e}");
        assert!(took >= Duration::from_secs(15), "gave up after {took:?}, before 15 s");
        assert!(took < Duration::from_secs(17), "gave up after {took:?}, well after 15 s");
        assert_eq!(hits.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn us_011_ac1_the_audience_window_cannot_fetch_a_page() {
        // US-011-AC1: pages are fetched for the host page only; the audience window is refused
        // and no request reaches the server.
        use crate::build_app;
        use presenter_core::windows::AUDIENCE_LABEL;
        use tauri::ipc::{CallbackFn, InvokeBody};
        use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
        use tauri::webview::InvokeRequest;
        use tauri::Manager;

        let (addr, hits) = server(Some(OK_REPLY));
        let mut app = build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window exists");
        let refused = get_ipc_response(
            &audience,
            InvokeRequest {
                cmd: "page_fetch".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: InvokeBody::Json(json!({ "url": format!("http://{addr}/doa?format=json") })),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        );
        let e = refused.expect_err("the audience window must be refused");
        assert!(e.to_string().contains("DENIED"), "{e}");
        thread::sleep(Duration::from_millis(200));
        assert_eq!(hits.load(Ordering::SeqCst), 0, "no request was made");
    }

    #[test]
    fn us_015_ac1_no_server_is_reported_as_offline() {
        // US-015-AC1: nothing listens on the port, as when there is no network.
        let port = {
            let l = TcpListener::bind("127.0.0.1:0").unwrap();
            l.local_addr().unwrap().port()
        };
        let e = fetch_page(&format!("http://127.0.0.1:{port}/x"), FETCH_TIMEOUT, false).expect_err("refused");
        assert!(e.starts_with("PAGE-OFFLINE"), "{e}");
    }
}
