//! Test-only fixture program (session 26): the real tablet server over a folder on disk (the
//! production web bundle, `dist/`), on 127.0.0.1, for the browser tests (playwright.config.ts).
//!
//!     cargo run -p core --example remote_fixture -- <bundle folder> <port> <control port>
//!
//! A second, loopback-only control port lets tests publish states as the app would:
//! `POST /publish` with `{"state": <presenting state>, "stage": {"width", "height"} | null}`, and
//! `GET /status` answers `{"clients": n}`. The control port exists in this program only, never in
//! the library or the app; it is the only place in the repo that reads a request body.
//!
//! Session 29: slide images from the web are fetched as the app fetches them (`CachedFetcher`: a
//! saved copy first, else the network, then saved), with a cache folder of this program's own
//! under the system temp folder and a plain `http://` GET (the browser tests serve their slide
//! images from a local server; the app itself uses its page fetcher, which also does https).

use presenter_core::cache::Cache;
use presenter_core::remote::bundle::DirBundle;
use presenter_core::remote::images::{CachedFetcher, ImageFetcher};
use presenter_core::remote::clock::SystemClock;
use presenter_core::remote::server::{RemoteServer, ServerConfig};
use presenter_core::remote::view::{Published, Stage};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::Arc;
use std::time::Duration;

/// The app version the fixture's events name (a fixture version, never the app's own).
const FIXTURE_BUILD: &str = "0.0.0-fixture";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [dir, port, control] = &args[..] else {
        eprintln!("usage: remote_fixture <bundle folder> <port> <control port>");
        std::process::exit(2);
    };
    let (port, control): (u16, u16) = (port.parse().expect("port"), control.parse().expect("control port"));
    let cache = std::env::temp_dir().join(format!("remote-fixture-cache-{}", std::process::id()));
    let fetcher: Arc<dyn ImageFetcher> = Arc::new(CachedFetcher { cache: Cache::new(cache), network: http_get });
    let server = Arc::new(
        RemoteServer::start_with(
            ServerConfig { bind: Ipv4Addr::LOCALHOST, port, build: FIXTURE_BUILD.into() },
            Arc::new(DirBundle::new(dir)),
            Arc::new(SystemClock::new()),
            Published::default(),
            Arc::new(|_| {}),
            Some(fetcher),
        )
        .unwrap_or_else(|e| panic!("tablet server did not start: {e:?}")),
    );
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, control)).expect("control port");
    eprintln!("remote_fixture: tablet server on 127.0.0.1:{port}, control on 127.0.0.1:{control}");
    for conn in listener.incoming().flatten() {
        let server = server.clone();
        std::thread::spawn(move || control_request(conn, &server));
    }
}

fn control_request(stream: TcpStream, server: &RemoteServer) {
    let mut reader = BufReader::new(stream.try_clone().expect("clone"));
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return;
    }
    let mut length = 0usize;
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h).is_err() || h.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                length = v.trim().parse().unwrap_or(0);
            }
        }
    }
    let mut body = vec![0u8; length];
    let _ = reader.read_exact(&mut body);
    let (status, answer) = match line.split_whitespace().take(2).collect::<Vec<_>>()[..] {
        ["GET", "/status"] => ("200 OK", json!({"clients": server.clients()})),
        ["POST", "/publish"] => match serde_json::from_slice::<Value>(&body) {
            Ok(v) => {
                let stage = v.get("stage").and_then(|s| Some(Stage { width: s.get("width")?.as_f64()?, height: s.get("height")?.as_f64()? }));
                server.publish(Published { state: v.get("state").cloned(), stage });
                ("200 OK", json!({"published": true}))
            }
            Err(e) => ("400 Bad Request", json!({"error": e.to_string()})),
        },
        _ => ("404 Not Found", json!({})),
    };
    let text = answer.to_string();
    let mut out = stream;
    let _ = write!(out, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n{text}", text.len());
}

/// A plain HTTP/1.0 GET of an `http://host:port/path` address: the content type and the body of a
/// 200 answer, else an error. Fixture only (the app fetches with its own page fetcher).
fn http_get(url: &str) -> Result<(String, Vec<u8>), String> {
    let rest = url.strip_prefix("http://").ok_or("PAGE-URL-SCHEME: fixture fetches http only")?;
    let (host, path) = rest.split_once('/').map(|(h, p)| (h, format!("/{p}"))).unwrap_or((rest, "/".into()));
    let mut stream = TcpStream::connect(host).map_err(|e| format!("PAGE-OFFLINE: {e}"))?;
    stream.set_read_timeout(Some(Duration::from_secs(10))).map_err(|e| e.to_string())?;
    write!(stream, "GET {path} HTTP/1.0\r\nHost: {host}\r\n\r\n").map_err(|e| format!("PAGE-OFFLINE: {e}"))?;
    let mut raw = Vec::new();
    stream.read_to_end(&mut raw).map_err(|e| format!("PAGE-OFFLINE: {e}"))?;
    let end = raw.windows(4).position(|w| w == b"\r\n\r\n").ok_or("PAGE-HTTP: no answer")?;
    let head = String::from_utf8_lossy(&raw[..end]).to_string();
    let status = head.split_whitespace().nth(1).unwrap_or("");
    if status != "200" {
        return Err(format!("PAGE-HTTP: the image request answered {status}"));
    }
    let content_type = head.lines().filter_map(|l| l.split_once(':')).find(|(k, _)| k.trim().eq_ignore_ascii_case("content-type")).map(|(_, v)| v.trim().to_string()).unwrap_or_default();
    Ok((content_type, raw[end + 4..].to_vec()))
}
