//! The read-only HTTP/1.1 server on `std::net` (US-050, US-051). GET and HEAD only; routes
//! `/`, `/stream`, `/asset/<id>` and the bundle's `/assets/<name>`; nothing else is served.
//!
//! Threads: one accepts connections, one turns published states into remote views and hands each
//! to every stream's queue, and one per connection answers it. A stream's thread writes its queue
//! without blocking, so a tablet that stops reading holds up nobody but itself (US-051-AC8).
//! No request is ever read past its head, and nothing a request holds is kept or used except its
//! method and path.

use super::bundle::BundleSource;
use super::clock::Clock;
use super::http::{method_allowed, parse_request_line, read_head, route, Route};
use super::images::{ImageFetcher, WebImages};
use super::limits::{ASSET_FETCH_WAIT, KEEPALIVE_AFTER, LINGER_BYTES, LINGER_TIME, MAX_STREAMS, POLL, RESPONSE_WRITE_TIMEOUT, STALLED_CLIENT_DROP, STOP_WAIT, TABLET_RETRY};
use super::policy::{ASSET_CACHE_CONTROL, NOSNIFF, TABLET_PAGE_CSP};
use super::view::{remote_view, remote_view_after, remote_view_step, Asset, Published, RemoteView, Step};
use std::collections::HashMap;
use std::io::{self, ErrorKind, Read, Write};
use std::net::{Ipv4Addr, Shutdown, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, TryRecvError};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// Where the server listens and which app version its events name.
pub struct ServerConfig {
    pub bind: Ipv4Addr,
    pub port: u16,
    pub build: String,
}

/// Why the server did not start.
#[derive(Debug)]
pub enum StartError {
    /// The port cannot be opened (in use, or not allowed): `REMOTE-PORT`.
    Port(io::Error),
    /// Anything else: `REMOTE-START`.
    Start(io::Error),
}

/// Told the number of open streams whenever it changes.
pub type ClientsListener = Arc<dyn Fn(usize) + Send + Sync>;

/// The latest remote view: the event text every stream sends and the images it names.
struct Current {
    event: Arc<str>,
    assets: HashMap<String, Asset>,
    /// Slide images from the web the latest view names: `<id>` to address (S29-slides).
    web: HashMap<String, String>,
}

struct Client {
    id: u64,
    queue: mpsc::Sender<Arc<str>>,
}

struct Shared {
    stop: AtomicBool,
    clock: Arc<dyn Clock>,
    bundle: Arc<dyn BundleSource>,
    current: Mutex<Current>,
    /// The laptop's fetches of those images, when the app gave a fetcher.
    web_images: Option<WebImages>,
    clients: Mutex<Vec<Client>>,
    next_id: AtomicU64,
    connections: AtomicUsize,
    on_clients: ClientsListener,
}

/// What the host hands the server: a whole state, or a step after the one before it (S33-lag).
#[derive(Clone)]
pub enum Message {
    Whole(Arc<Published>),
    Step(Arc<Step>),
}

pub struct RemoteServer {
    shared: Arc<Shared>,
    port: u16,
    publish: mpsc::Sender<Message>,
    accept: Option<JoinHandle<()>>,
    worker: Option<JoinHandle<()>>,
}

/// One SSE event: the view's JSON on one `data:` line (JSON text holds no raw line break).
fn event_text(json: &str) -> Arc<str> {
    Arc::from(format!("data: {json}\n\n"))
}

impl RemoteServer {
    pub fn start(config: ServerConfig, bundle: Arc<dyn BundleSource>, clock: Arc<dyn Clock>, initial: Published, on_clients: ClientsListener) -> Result<Self, StartError> {
        Self::start_with(config, bundle, clock, initial, on_clients, None)
    }

    /// As `start`, with the fetcher of slide images from the web (S29-slides). Without one, such an
    /// image is still named `/asset/<id>` and answered 404.
    pub fn start_with(config: ServerConfig, bundle: Arc<dyn BundleSource>, clock: Arc<dyn Clock>, initial: Published, on_clients: ClientsListener, fetcher: Option<Arc<dyn ImageFetcher>>) -> Result<Self, StartError> {
        let listener = TcpListener::bind((config.bind, config.port)).map_err(|e| match e.kind() {
            ErrorKind::AddrInUse | ErrorKind::PermissionDenied | ErrorKind::AddrNotAvailable => StartError::Port(e),
            _ => StartError::Start(e),
        })?;
        let port = listener.local_addr().map_err(StartError::Start)?.port();
        listener.set_nonblocking(true).map_err(StartError::Start)?;
        let view = remote_view(&initial, &config.build);
        let web_images = fetcher.map(|f| WebImages::start(f, clock.clone()));
        if let Some(w) = &web_images {
            w.want(&view.fetch_order);
        }
        let shared = Arc::new(Shared {
            stop: AtomicBool::new(false),
            clock,
            bundle,
            current: Mutex::new(Current { event: event_text(&view.json), assets: view.assets.clone(), web: view.web.clone() }),
            web_images,
            clients: Mutex::new(Vec::new()),
            next_id: AtomicU64::new(0),
            connections: AtomicUsize::new(0),
            on_clients,
        });
        let (publish, published) = mpsc::channel::<Message>();
        let worker_shared = shared.clone();
        let build = config.build;
        let worker = std::thread::Builder::new()
            .name("remote-publish".into())
            .spawn(move || {
                // The previous state and its view: images it already decoded are reused (S29-freeze).
                let mut prev: (Arc<Published>, RemoteView) = (Arc::new(initial), view);
                // Ends when every sender is gone (the server stopped).
                while let Ok(message) = published.recv() {
                    let (state, view) = match message {
                        Message::Whole(p) => {
                            let view = remote_view_after(&p, &build, Some((prev.0.as_ref(), &prev.1)));
                            (p, view)
                        }
                        Message::Step(step) => {
                            let view = remote_view_step(&step, &build, &prev.1);
                            // The last whole state stays the one images are compared with, unless this
                            // step brought an image of its own: that place no longer matches it.
                            let state = if view.decoded == 0 { prev.0.clone() } else { Arc::new(Published::default()) };
                            (state, view)
                        }
                    };
                    // The host's state, not a tablet, says which web images the laptop fetches.
                    // Named before the event goes out, so a tablet that asks for an image as soon
                    // as it reads the event finds it held or being fetched, never unknown (S32-retry;
                    // the S29 review's "broadcast before want" gap).
                    if let Some(w) = &worker_shared.web_images {
                        w.want(&view.fetch_order);
                    }
                    let whole = event_text(&view.json);
                    let step = view.step_json.as_deref().map(event_text).unwrap_or_else(|| whole.clone());
                    worker_shared.broadcast(whole, step, view.assets.clone(), view.web.clone());
                    prev = (state, view);
                }
            })
            .map_err(StartError::Start)?;
        let accept_shared = shared.clone();
        let accept = std::thread::Builder::new()
            .name("remote-accept".into())
            .spawn(move || accept_loop(listener, accept_shared))
            .map_err(StartError::Start)?;
        Ok(RemoteServer { shared, port, publish, accept: Some(accept), worker: Some(worker) })
    }

    /// The port it listens on (the one asked for, or the one the OS chose for port 0).
    pub fn port(&self) -> u16 {
        self.port
    }

    /// Hand a published state to the server. Never waits for a client.
    pub fn publish(&self, published: Published) {
        let _ = self.publish.send(Message::Whole(Arc::new(published)));
    }

    /// As `publish`, for a state that keeps what the one before it had.
    pub fn publish_step(&self, state: serde_json::Value, kept: Vec<String>, stage: Option<super::view::Stage>) {
        let _ = self.publish.send(Message::Step(Arc::new(Step { state, kept, stage })));
    }

    /// A sender that hands published states to this server (see `publish`), shared, not copied.
    pub fn publisher(&self) -> mpsc::Sender<Message> {
        self.publish.clone()
    }

    /// Open streams now.
    pub fn clients(&self) -> usize {
        self.shared.clients.lock().map(|c| c.len()).unwrap_or(0)
    }

    /// Close the listening socket and every open connection, within 2 seconds (US-050-AC2).
    pub fn stop(mut self) {
        self.shutdown();
    }

    fn shutdown(&mut self) {
        self.shared.stop.store(true, Ordering::SeqCst);
        if let Some(a) = self.accept.take() {
            let _ = a.join(); // the listener is dropped (closed) when the loop ends
        }
        let deadline = Instant::now() + STOP_WAIT;
        while self.shared.connections.load(Ordering::SeqCst) > 0 && Instant::now() < deadline {
            std::thread::sleep(POLL / 2);
        }
        // Ending the worker: replace our sender so the channel closes once no `publisher()` clone
        // is left; the worker thread then ends by itself (it is not waited for).
        let (dead, _) = mpsc::channel();
        self.publish = dead;
        self.worker.take();
        if let Some(w) = &self.shared.web_images {
            w.stop();
        }
    }
}

impl Drop for RemoteServer {
    fn drop(&mut self) {
        if self.accept.is_some() {
            self.shutdown();
        }
    }
}

impl Shared {
    /// Make `event` the current view (what a joining stream is sent) and queue `step`, the same event
    /// after the one before it, for every open stream, in publish order.
    fn broadcast(&self, event: Arc<str>, step: Arc<str>, assets: HashMap<String, Asset>, web: HashMap<String, String>) {
        let Ok(mut current) = self.current.lock() else { return };
        *current = Current { event, assets, web };
        if let Ok(clients) = self.clients.lock() {
            for c in clients.iter() {
                let _ = c.queue.send(step.clone());
            }
        }
    }

    fn notify_clients(&self) {
        let n = self.clients.lock().map(|c| c.len()).unwrap_or(0);
        (self.on_clients)(n);
    }
}

fn accept_loop(listener: TcpListener, shared: Arc<Shared>) {
    while !shared.stop.load(Ordering::SeqCst) {
        match listener.accept() {
            Ok((stream, _)) => {
                shared.connections.fetch_add(1, Ordering::SeqCst);
                let s = shared.clone();
                let spawned = std::thread::Builder::new().name("remote-conn".into()).spawn(move || {
                    handle(stream, &s);
                    s.connections.fetch_sub(1, Ordering::SeqCst);
                });
                if spawned.is_err() {
                    shared.connections.fetch_sub(1, Ordering::SeqCst);
                }
            }
            Err(e) if e.kind() == ErrorKind::Interrupted => {}
            Err(_) => std::thread::sleep(POLL),
        }
    }
}

/// A plain answer: status, extra headers and body (no body for HEAD).
struct Answer {
    status: u16,
    reason: &'static str,
    content_type: String,
    headers: Vec<(&'static str, String)>,
    body: Vec<u8>,
}

impl Answer {
    fn new(status: u16, reason: &'static str, content_type: &str, body: Vec<u8>) -> Self {
        Answer { status, reason, content_type: content_type.into(), headers: Vec::new(), body }
    }
    fn text(status: u16, reason: &'static str) -> Self {
        Self::new(status, reason, "text/plain; charset=utf-8", reason.as_bytes().to_vec())
    }
    fn with(mut self, name: &'static str, value: &str) -> Self {
        self.headers.push((name, value.into()));
        self
    }
    fn head_bytes(&self) -> Vec<u8> {
        let mut h = format!("HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\n{}: {}\r\n", self.status, self.reason, self.content_type, self.body.len(), NOSNIFF.0, NOSNIFF.1);
        for (k, v) in &self.headers {
            h.push_str(&format!("{k}: {v}\r\n"));
        }
        h.push_str("Connection: close\r\n\r\n");
        h.into_bytes()
    }
}

fn handle(mut stream: TcpStream, shared: &Shared) {
    // An accepted socket may inherit the listener's non-blocking mode on some systems.
    if stream.set_nonblocking(false).is_err() || stream.set_read_timeout(Some(POLL)).is_err() {
        return;
    }
    let _ = stream.set_nodelay(true);
    let Ok(head) = read_head(&mut stream, shared.clock.as_ref(), &shared.stop) else {
        // Too long, too slow, or gone: closed without an answer (US-050-AC9).
        let _ = stream.shutdown(Shutdown::Both);
        return;
    };
    let Some(line) = parse_request_line(&head) else {
        return answer(stream, false, Answer::text(400, "Bad Request"));
    };
    let is_head = line.method == "HEAD";
    if !method_allowed(&line.method) {
        return answer(stream, false, Answer::text(405, "Method Not Allowed").with("Allow", "GET, HEAD"));
    }
    match route(&line.target) {
        Route::Page => match shared.bundle.file("remote.html") {
            Some(f) => answer(stream, is_head, Answer::new(200, "OK", "text/html; charset=utf-8", f.bytes).with("Content-Security-Policy", TABLET_PAGE_CSP).with("Cache-Control", "no-cache")),
            None => answer(stream, is_head, Answer::text(404, "Not Found")),
        },
        Route::BundleFile(path) => match shared.bundle.file(&path) {
            Some(f) => answer(stream, is_head, Answer::new(200, "OK", &f.mime, f.bytes).with("Cache-Control", "no-cache")),
            None => answer(stream, is_head, Answer::text(404, "Not Found")),
        },
        Route::Asset(id) => {
            let (held, web) = match shared.current.lock() {
                Ok(c) => (c.assets.get(&id).cloned(), c.web.get(&id).cloned()),
                Err(_) => (None, None),
            };
            // A slide image from the web that the latest state names: held, or once the laptop's
            // fetch of it ends. The request only waits; it never starts a fetch.
            let found = held.or_else(|| {
                let url = web?;
                shared.web_images.as_ref()?.get(&url, ASSET_FETCH_WAIT)
            });
            match found {
                Some(a) => answer(stream, is_head, Answer::new(200, "OK", &a.mime, a.bytes.as_ref().clone()).with("Cache-Control", ASSET_CACHE_CONTROL)),
                None => answer(stream, is_head, Answer::text(404, "Not Found")),
            }
        }
        Route::Stream if is_head => answer(stream, true, Answer::new(200, "OK", "text/event-stream", Vec::new()).with("Cache-Control", "no-store")),
        Route::Stream => serve_stream(stream, shared),
        Route::NotFound => answer(stream, is_head, Answer::text(404, "Not Found")),
    }
}

/// Write an answer, then close without resetting the connection (see `LINGER_BYTES`).
fn answer(mut stream: TcpStream, is_head: bool, a: Answer) {
    let _ = stream.set_write_timeout(Some(RESPONSE_WRITE_TIMEOUT));
    let mut out = a.head_bytes();
    if !is_head {
        out.extend_from_slice(&a.body);
    }
    if stream.write_all(&out).is_err() {
        return;
    }
    let _ = stream.flush();
    let _ = stream.shutdown(Shutdown::Write);
    // Discard, unread, whatever the client still sends, so the close does not reset the
    // connection before the client has read the answer.
    let _ = stream.set_read_timeout(Some(LINGER_TIME));
    let started = Instant::now();
    let mut discarded = 0usize;
    let mut sink = [0u8; 4096];
    while discarded < LINGER_BYTES && started.elapsed() < LINGER_TIME {
        match stream.read(&mut sink) {
            Ok(0) | Err(_) => break,
            Ok(n) => discarded += n,
        }
    }
}

/// Register a stream (or answer 503 when `MAX_STREAMS` are open), then write its events until it
/// closes, stalls, or the server stops.
fn serve_stream(stream: TcpStream, shared: &Shared) {
    let (tx, rx) = mpsc::channel::<Arc<str>>();
    let id = shared.next_id.fetch_add(1, Ordering::SeqCst);
    // Lock order: current, then clients (as `broadcast`), so the first event is exactly the
    // view current when the stream joined and every later one follows it.
    let first = {
        let Ok(current) = shared.current.lock() else { return };
        let Ok(mut clients) = shared.clients.lock() else { return };
        if clients.len() >= MAX_STREAMS {
            None
        } else {
            clients.push(Client { id, queue: tx });
            Some(current.event.clone())
        }
    };
    let Some(first) = first else {
        return answer(stream, false, Answer::text(503, "Service Unavailable").with("Retry-After", &TABLET_RETRY.as_secs().to_string()));
    };
    shared.notify_clients();
    write_stream(stream, shared, rx, first);
    if let Ok(mut clients) = shared.clients.lock() {
        clients.retain(|c| c.id != id);
    }
    shared.notify_clients();
}

fn write_stream(mut stream: TcpStream, shared: &Shared, rx: mpsc::Receiver<Arc<str>>, first: Arc<str>) {
    if stream.set_nonblocking(true).is_err() {
        return;
    }
    let head = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\n{}: {}\r\nConnection: keep-alive\r\n\r\nretry: {}\n\n",
        NOSNIFF.0,
        NOSNIFF.1,
        TABLET_RETRY.as_millis()
    );
    let mut pending: Vec<u8> = head.into_bytes();
    pending.extend_from_slice(first.as_bytes());
    let clock = shared.clock.as_ref();
    let mut last_sent = clock.now();
    let mut last_progress = clock.now();
    let mut sink = [0u8; 1024];
    loop {
        if shared.stop.load(Ordering::SeqCst) {
            break;
        }
        // Take what was published, waiting only when there is nothing left to write.
        let next = if pending.is_empty() { rx.recv_timeout(POLL).map_err(|e| e == RecvTimeoutError::Disconnected) } else { rx.try_recv().map_err(|e| e == TryRecvError::Disconnected) };
        match next {
            Ok(event) => {
                pending.extend_from_slice(event.as_bytes());
                while let Ok(more) = rx.try_recv() {
                    pending.extend_from_slice(more.as_bytes());
                }
            }
            Err(true) => break,
            Err(false) => {}
        }
        let now = clock.now();
        if pending.is_empty() {
            last_progress = now;
            if now.saturating_sub(last_sent) >= KEEPALIVE_AFTER {
                pending.extend_from_slice(b": keep-alive\n\n");
            }
        }
        if !pending.is_empty() {
            match stream.write(&pending) {
                Ok(0) => break,
                Ok(n) => {
                    pending.drain(..n);
                    last_progress = clock.now();
                    if pending.is_empty() {
                        last_sent = last_progress;
                    }
                }
                Err(e) if e.kind() == ErrorKind::WouldBlock => {
                    if clock.now().saturating_sub(last_progress) >= STALLED_CLIENT_DROP {
                        break; // accepted no data for 10 s (US-051-AC8)
                    }
                    std::thread::sleep(Duration::from_millis(5));
                }
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(_) => break,
            }
        }
        // Has the tablet gone? (It sends nothing after its request; anything it does send is
        // discarded unread.)
        match stream.read(&mut sink) {
            Ok(0) => break,
            Ok(_) => {}
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::Interrupted) => {}
            Err(_) => break,
        }
    }
    let _ = stream.shutdown(Shutdown::Both);
}
