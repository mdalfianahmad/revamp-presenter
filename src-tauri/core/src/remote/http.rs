//! Reading a request head within the limits, and choosing a route (US-050-AC4, AC5, AC9).
//! Only the request line is used: no header and no body ever changes what is answered.

use super::clock::Clock;
use super::limits::{HEADER_DEADLINE, MAX_REQUEST_HEAD, MAX_REQUEST_LINE};
use std::io::{ErrorKind, Read};
use std::net::TcpStream;
use std::sync::atomic::{AtomicBool, Ordering};

/// What a request asks for.
#[derive(Debug, PartialEq, Eq)]
pub enum Route {
    /// `/`: the tablet page.
    Page,
    /// `/stream`: the live stream.
    Stream,
    /// `/asset/<id>`: an image of the latest state.
    Asset(String),
    /// `/assets/<name>`: a file of the bundle (a script, style, font or logo the page loads).
    BundleFile(String),
    NotFound,
}

/// A parsed request line.
#[derive(Debug, PartialEq, Eq)]
pub struct RequestLine {
    pub method: String,
    pub target: String,
}

/// Why no request line could be read; the connection is closed without an answer.
#[derive(Debug, PartialEq, Eq)]
pub enum HeadError {
    /// The request line is longer than `MAX_REQUEST_LINE`, or the head than `MAX_REQUEST_HEAD`.
    TooLong,
    /// The headers were not finished within `HEADER_DEADLINE`.
    Deadline,
    /// The client closed, or the socket failed, or the server is stopping.
    Gone,
}

/// Read until the end of the request head (a blank line). The stream must have a short read
/// timeout so the clock and the stop flag are looked at while waiting.
pub fn read_head(stream: &mut TcpStream, clock: &dyn Clock, stop: &AtomicBool) -> Result<Vec<u8>, HeadError> {
    let started = clock.now();
    let mut head = Vec::new();
    let mut buf = [0u8; 4096];
    loop {
        if stop.load(Ordering::SeqCst) {
            return Err(HeadError::Gone);
        }
        if clock.now().saturating_sub(started) >= HEADER_DEADLINE {
            return Err(HeadError::Deadline);
        }
        match stream.read(&mut buf) {
            Ok(0) => return Err(HeadError::Gone),
            Ok(n) => head.extend_from_slice(&buf[..n]),
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => continue,
            Err(_) => return Err(HeadError::Gone),
        }
        let line_len = head.iter().position(|&b| b == b'\n').map(|p| if p > 0 && head[p - 1] == b'\r' { p - 1 } else { p });
        match line_len {
            Some(len) if len > MAX_REQUEST_LINE => return Err(HeadError::TooLong),
            None if head.len() > MAX_REQUEST_LINE => return Err(HeadError::TooLong),
            _ => {}
        }
        if let Some(end) = head_end(&head) {
            head.truncate(end);
            return Ok(head);
        }
        if head.len() > MAX_REQUEST_HEAD {
            return Err(HeadError::TooLong);
        }
    }
}

/// Where the head ends (after the blank line), if it does.
fn head_end(bytes: &[u8]) -> Option<usize> {
    let crlf = bytes.windows(4).position(|w| w == b"\r\n\r\n").map(|p| p + 4);
    let lf = bytes.windows(2).position(|w| w == b"\n\n").map(|p| p + 2);
    match (crlf, lf) {
        (Some(a), Some(b)) => Some(a.min(b)),
        (a, b) => a.or(b),
    }
}

/// The method and target of `METHOD TARGET HTTP/1.x`, or None when the line is not that.
pub fn parse_request_line(head: &[u8]) -> Option<RequestLine> {
    let end = head.iter().position(|&b| b == b'\n')?;
    let line = std::str::from_utf8(&head[..end]).ok()?.trim_end_matches('\r');
    let mut parts = line.split(' ');
    let (method, target, version) = (parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() || method.is_empty() || target.is_empty() || !matches!(version, "HTTP/1.0" | "HTTP/1.1") {
        return None;
    }
    if !method.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b)) {
        return None;
    }
    Some(RequestLine { method: method.to_string(), target: target.to_string() })
}

/// Only GET and HEAD are answered (US-050-AC4).
pub fn method_allowed(method: &str) -> bool {
    method == "GET" || method == "HEAD"
}

/// An image id: 64 lowercase hex digits.
pub fn is_asset_id(id: &str) -> bool {
    id.len() == 64 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// A bundle file name under `/assets/`: one segment of letters, digits, `.`, `_` and `-`, not
/// starting with a dot.
fn is_bundle_name(name: &str) -> bool {
    !name.is_empty() && !name.starts_with('.') && name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

/// The route for a request target. A query string is ignored. Any target holding `..`, a
/// percent sign (an encoded character), a backslash or a colon names nothing (US-050-AC5).
pub fn route(target: &str) -> Route {
    let path = target.split(['?', '#']).next().unwrap_or("");
    if !path.starts_with('/') || path.contains("..") || path.contains('%') || path.contains('\\') || path.contains(':') {
        return Route::NotFound;
    }
    match path {
        "/" => Route::Page,
        "/stream" => Route::Stream,
        _ => {
            if let Some(id) = path.strip_prefix("/asset/") {
                if is_asset_id(id) {
                    return Route::Asset(id.to_string());
                }
            } else if let Some(name) = path.strip_prefix("/assets/") {
                if is_bundle_name(name) {
                    return Route::BundleFile(format!("assets/{name}"));
                }
            }
            Route::NotFound
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // US-050-AC5
    #[test]
    fn us_050_ac5_routes_name_only_the_page_the_stream_images_and_bundle_assets() {
        assert_eq!(route("/"), Route::Page);
        assert_eq!(route("/?x=1"), Route::Page);
        assert_eq!(route("/stream"), Route::Stream);
        assert_eq!(route("/assets/remote-1.js"), Route::BundleFile("assets/remote-1.js".into()));
        let id = "a".repeat(64);
        assert_eq!(route(&format!("/asset/{id}")), Route::Asset(id));
        for nf in ["/index.html", "/audience.html", "/remote.html", "/assets/sub/x.js", "/assets/.hidden", "/asset/ABC", "*", "http://x/", "/stream/", "/assets/a%20b.js", "/a/../b", "/C:/x"] {
            assert_eq!(route(nf), Route::NotFound, "{nf}");
        }
    }

    // US-050-AC4
    #[test]
    fn us_050_ac4_only_get_and_head_are_allowed_methods() {
        assert!(method_allowed("GET") && method_allowed("HEAD"));
        for m in ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "get", "head", "TRACE"] {
            assert!(!method_allowed(m), "{m}");
        }
        assert_eq!(parse_request_line(b"GET / HTTP/1.1\r\n\r\n"), Some(RequestLine { method: "GET".into(), target: "/".into() }));
        for bad in [&b"GET /\r\n\r\n"[..], b"GET  / HTTP/1.1\r\n", b"GET / HTTP/2\r\n", b"G(T / HTTP/1.1\r\n", b"\r\n"] {
            assert_eq!(parse_request_line(bad), None, "{:?}", String::from_utf8_lossy(bad));
        }
    }
}
