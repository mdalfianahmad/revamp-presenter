//! Helpers: a bundle folder, a running server, plain HTTP requests and a stream reader.

use crate::remote::announce::FakeAnnouncer;
use crate::remote::bundle::DirBundle;
use crate::remote::clock::ManualClock;
use crate::remote::controller::{ControllerParts, RemoteController};
use crate::remote::net::{Addresses, FixedAddresses};
use crate::remote::server::{RemoteServer, ServerConfig};
use crate::remote::status::RemoteStatus;
use crate::remote::view::Published;
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const BUILD: &str = "9.9.9-test";
pub const PAGE: &[u8] = b"<!doctype html><html><head><script type=\"module\" src=\"/assets/remote-abc.js\"></script></head><body></body></html>";
pub const SCRIPT: &[u8] = b"document.body.dataset.ok = '1';";
pub const SECRET: &str = "SECRET-OUTSIDE-THE-BUNDLE";
/// The first bytes of a PNG file, then some more.
pub const PNG_BYTES: &[u8] = &[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, b'I', b'H', b'D', b'R', 1, 2, 3, 4];

static NEXT: AtomicU64 = AtomicU64::new(0);

/// A fresh folder holding a bundle (`<dir>/bundle`) and a file outside it (`<dir>/secret.txt`).
pub struct BundleDir {
    pub dir: PathBuf,
    pub root: PathBuf,
    pub secret: PathBuf,
}

impl Drop for BundleDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

pub fn bundle_dir() -> BundleDir {
    let n = NEXT.fetch_add(1, Ordering::SeqCst);
    let dir = std::env::temp_dir().join(format!("remote-test-{}-{}", std::process::id(), n));
    let root = dir.join("bundle");
    std::fs::create_dir_all(root.join("assets")).unwrap();
    std::fs::create_dir_all(root.join("data")).unwrap();
    std::fs::write(root.join("remote.html"), PAGE).unwrap();
    std::fs::write(root.join("index.html"), b"HOST PAGE").unwrap();
    std::fs::write(root.join("audience.html"), b"AUDIENCE PAGE").unwrap();
    std::fs::write(root.join("assets/remote-abc.js"), SCRIPT).unwrap();
    std::fs::write(root.join("assets/remote-abc.css"), b"body{background:#000}").unwrap();
    std::fs::write(root.join("assets/font-x.woff2"), [0u8, 1, 2, 3, 255]).unwrap();
    std::fs::write(root.join("assets/revamp-y.png"), PNG_BYTES).unwrap();
    std::fs::write(root.join("data/quran.csv"), b"DATA FILE").unwrap();
    let secret = dir.join("secret.txt");
    std::fs::write(&secret, SECRET).unwrap();
    BundleDir { dir, root, secret }
}

/// Every file under `root` with its bytes, sorted (to prove nothing was written).
pub fn folder_snapshot(root: &Path) -> Vec<(PathBuf, Vec<u8>)> {
    fn walk(p: &Path, out: &mut Vec<(PathBuf, Vec<u8>)>) {
        for e in std::fs::read_dir(p).unwrap() {
            let path = e.unwrap().path();
            if path.is_dir() {
                walk(&path, out)
            } else {
                out.push((path.clone(), std::fs::read(&path).unwrap()))
            }
        }
    }
    let mut out = Vec::new();
    walk(root, &mut out);
    out.sort();
    out
}

pub struct Harness {
    pub server: Option<RemoteServer>,
    pub clock: Arc<ManualClock>,
    pub bundle: BundleDir,
}

impl Harness {
    pub fn port(&self) -> u16 {
        self.server.as_ref().unwrap().port()
    }
    pub fn server(&self) -> &RemoteServer {
        self.server.as_ref().unwrap()
    }
}

impl Drop for Harness {
    fn drop(&mut self) {
        if let Some(s) = self.server.take() {
            s.stop();
        }
    }
}

/// A server on 127.0.0.1 (a port the OS chooses) over a fresh bundle folder, with a manual clock.
pub fn start_server(initial: Published) -> Harness {
    let bundle = bundle_dir();
    let clock = Arc::new(ManualClock::new());
    let server = RemoteServer::start(
        ServerConfig { bind: Ipv4Addr::LOCALHOST, port: 0, build: BUILD.into() },
        Arc::new(DirBundle::new(&bundle.root)),
        clock.clone(),
        initial,
        Arc::new(|_| {}),
    )
    .expect("server starts");
    Harness { server: Some(server), clock, bundle }
}

/// A port nothing listens on now (the OS chose it, then it was released).
pub fn free_port() -> u16 {
    let l = TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap();
    let p = l.local_addr().unwrap().port();
    drop(l);
    p
}

/// A controller over fresh parts: fake addresses and a fake announcer; it binds `bind`.
pub struct ControllerHarness {
    pub controller: RemoteController,
    pub announcer: FakeAnnouncer,
    pub statuses: Arc<Mutex<Vec<RemoteStatus>>>,
    /// Kept so the clock and the bundle folder live as long as the controller.
    #[allow(dead_code)]
    pub clock: Arc<ManualClock>,
    #[allow(dead_code)]
    pub bundle: BundleDir,
}

pub fn controller(bind: Ipv4Addr, addresses: Arc<dyn Addresses>) -> ControllerHarness {
    let bundle = bundle_dir();
    let clock = Arc::new(ManualClock::new());
    let announcer = FakeAnnouncer::default();
    let statuses = Arc::new(Mutex::new(Vec::new()));
    let seen = statuses.clone();
    let controller = RemoteController::new(ControllerParts {
        bundle: Arc::new(DirBundle::new(&bundle.root)),
        clock: clock.clone(),
        addresses,
        announcer: Box::new(announcer.clone()),
        build: BUILD.into(),
        bind,
        on_status: Arc::new(move |s| seen.lock().unwrap().push(s)),
    });
    ControllerHarness { controller, announcer, statuses, clock, bundle }
}

pub fn fixed_addresses() -> Arc<dyn Addresses> {
    Arc::new(FixedAddresses(vec![Ipv4Addr::new(192, 168, 1, 10)]))
}

#[derive(Debug)]
pub struct Response {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Response {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

/// Parse a whole answer (status line, headers, body until the end).
pub fn parse_response(raw: &[u8]) -> Option<Response> {
    let end = raw.windows(4).position(|w| w == b"\r\n\r\n")?;
    let head = std::str::from_utf8(&raw[..end]).ok()?;
    let mut lines = head.split("\r\n");
    let status = lines.next()?.split(' ').nth(1)?.parse().ok()?;
    let headers = lines.filter_map(|l| l.split_once(':')).map(|(k, v)| (k.trim().to_string(), v.trim().to_string())).collect();
    Some(Response { status, headers, body: raw[end + 4..].to_vec() })
}

/// Send `raw` and read everything until the server closes (at most 5 s).
pub fn request_raw(port: u16, raw: &[u8]) -> Vec<u8> {
    let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
    s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    s.write_all(raw).unwrap();
    let mut out = Vec::new();
    let mut buf = [0u8; 65536];
    loop {
        match s.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => out.extend_from_slice(&buf[..n]),
            Err(_) => break,
        }
    }
    out
}

pub fn request(port: u16, raw: &[u8]) -> Response {
    let bytes = request_raw(port, raw);
    parse_response(&bytes).unwrap_or_else(|| panic!("no HTTP answer to {:?}: {:?}", String::from_utf8_lossy(&raw[..raw.len().min(80)]), String::from_utf8_lossy(&bytes)))
}

pub fn get(port: u16, path: &str) -> Response {
    request(port, format!("GET {path} HTTP/1.1\r\nHost: tablet\r\n\r\n").as_bytes())
}

/// True when the server closed the connection (end of stream or reset) within `within`.
pub fn closed_within(s: &mut TcpStream, within: Duration) -> bool {
    let start = Instant::now();
    s.set_read_timeout(Some(Duration::from_millis(50))).unwrap();
    let mut buf = [0u8; 65536];
    while start.elapsed() < within {
        match s.read(&mut buf) {
            Ok(0) => return true,
            Ok(_) => continue,
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => continue,
            Err(_) => return true,
        }
    }
    false
}

/// A stream client: `GET /stream`, then events (`data:` blocks) and comment lines.
pub struct Sse {
    pub stream: TcpStream,
    pub response: Response,
    buf: Vec<u8>,
}

impl Sse {
    pub fn connect(port: u16) -> Sse {
        Self::try_connect(port).expect("stream answered 200")
    }

    /// The answer's head when it is not 200 (for example 503).
    pub fn try_connect(port: u16) -> Result<Sse, Response> {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        stream.write_all(b"GET /stream HTTP/1.1\r\nHost: tablet\r\nAccept: text/event-stream\r\n\r\n").unwrap();
        stream.set_read_timeout(Some(Duration::from_millis(50))).unwrap();
        let mut buf = Vec::new();
        let start = Instant::now();
        let mut chunk = [0u8; 65536];
        let head_end = loop {
            if let Some(p) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                break p;
            }
            assert!(start.elapsed() < Duration::from_secs(5), "no stream head: {:?}", String::from_utf8_lossy(&buf));
            match stream.read(&mut chunk) {
                Ok(0) => break buf.windows(4).position(|w| w == b"\r\n\r\n").expect("closed before the head"),
                Ok(n) => buf.extend_from_slice(&chunk[..n]),
                Err(_) => continue,
            }
        };
        let response = parse_response(&buf[..head_end + 4]).unwrap();
        let rest = buf[head_end + 4..].to_vec();
        if response.status != 200 {
            let mut body = rest;
            let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
            let _ = stream.read_to_end(&mut body);
            return Err(Response { body, ..response });
        }
        Ok(Sse { stream, response, buf: rest })
    }

    /// The next block (text up to a blank line), or None after `within`.
    pub fn next_block(&mut self, within: Duration) -> Option<String> {
        let start = Instant::now();
        let mut chunk = [0u8; 1 << 20];
        // Where the search goes on from: what was searched before the last read is not searched again.
        let mut from = 0;
        loop {
            if let Some(p) = self.buf[from..].windows(2).position(|w| w == b"\n\n").map(|p| p + from) {
                let block = String::from_utf8(self.buf[..p].to_vec()).unwrap();
                self.buf.drain(..p + 2);
                return Some(block);
            }
            from = self.buf.len().saturating_sub(1);
            if start.elapsed() >= within {
                return None;
            }
            match self.stream.read(&mut chunk) {
                Ok(0) => return None,
                Ok(n) => self.buf.extend_from_slice(&chunk[..n]),
                Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => {}
                Err(_) => return None,
            }
        }
    }

    /// The JSON text of the next event (skipping `retry:` and comment blocks), or None.
    pub fn next_event(&mut self, within: Duration) -> Option<String> {
        let start = Instant::now();
        loop {
            let left = within.checked_sub(start.elapsed())?;
            let block = self.next_block(left)?;
            let data: Vec<&str> = block.lines().filter_map(|l| l.strip_prefix("data: ")).collect();
            if !data.is_empty() {
                return Some(data.join("\n"));
            }
        }
    }

    pub fn next_json(&mut self, within: Duration) -> Option<serde_json::Value> {
        self.next_event(within).map(|t| serde_json::from_str(&t).expect("event is JSON"))
    }

    pub fn close(self) {
        let _ = self.stream.shutdown(Shutdown::Both);
    }
}

/// Wait until `f` holds, at most `within`.
pub fn eventually(within: Duration, mut f: impl FnMut() -> bool) -> bool {
    let start = Instant::now();
    while start.elapsed() < within {
        if f() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    f()
}

pub fn data_url(mime: &str, bytes: &[u8]) -> String {
    use base64::Engine;
    format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}
