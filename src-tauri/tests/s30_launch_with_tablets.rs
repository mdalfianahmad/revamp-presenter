//! Session 30 (launch hang, US-053-AC1 and US-050-AC1): the real app opens with tablet displays on,
//! and with them off, on the real runtime (Wry + WebKitGTK), as the shipped host page runs it.
//!
//! Owner report: "now opening the app hangs, it doesn't even open" with `remote.enabled` true in
//! `config.json`. Each case starts the real app (`build_app`, the real context) with a seeded
//! `config.json` in a temporary `XDG_CONFIG_HOME`, loads the real host page (which calls
//! `remote_apply` on mount, then polls `remote_status`), keeps reading `remote_status` on the main
//! thread as that poll does, and checks:
//! - on: the main loop keeps making progress and the tablet server ends up running (its port
//!   answers) within a few seconds;
//! - off: the main loop keeps making progress and nothing listens on the configured port.
//!
//! Each case runs in its own child process (a process can start one app). The child has a
//! watchdog: when its main loop makes no progress for 4 s it fails at once; the parent also kills
//! a child that has not finished in time. A hang fails CI within seconds; it never hangs it.
//!
//! Needs a display: CI runs it under `xvfb-run`. Custom harness (`harness = false`): GTK on the
//! main thread of each child. With no display this test FAILS; it never skips. A debug test build
//! loads the configured `devUrl`, so the parent serves `dist/` there itself.

use presenter_core::windows::HOST_LABEL;
use revamp_presenter_lib::remote::{self, RemoteState};
use serde_json::json;
use std::io::{BufRead, BufReader, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Manager, Wry};

/// The child fails when its main loop makes no progress for this long.
const STALL: Duration = Duration::from_secs(4);
/// The host page is up within this.
const PAGE: Duration = Duration::from_secs(30);
/// With tablet displays on, the server runs within this of the host page being up.
const SERVER: Duration = Duration::from_secs(5);
/// The parent kills a child still running after this.
const CHILD: Duration = Duration::from_secs(90);

const CHILD_ENV: &str = "S30_LAUNCH_CHILD";
const PORT_ENV: &str = "S30_LAUNCH_PORT";

// ---- the parent: serves dist/, runs each case in a child process ----

fn content_type(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript",
        "css" => "text/css",
        "json" => "application/json",
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "txt" => "text/plain; charset=utf-8",
        "csv" => "text/csv; charset=utf-8",
        "xml" => "application/xml",
        _ => "application/octet-stream",
    }
}

/// Answer one request from `root`.
fn serve_one(mut stream: TcpStream, root: &Path) {
    let mut line = String::new();
    let mut reader = BufReader::new(stream.try_clone().expect("clone stream"));
    if reader.read_line(&mut line).is_err() {
        return;
    }
    loop {
        let mut header = String::new();
        match reader.read_line(&mut header) {
            Ok(0) | Err(_) => break,
            Ok(_) if header == "\r\n" || header == "\n" => break,
            Ok(_) => {}
        }
    }
    let target = line.split_whitespace().nth(1).unwrap_or("/").to_string();
    let path = target.split(['?', '#']).next().unwrap_or("/").trim_start_matches('/').to_string();
    let path = if path.is_empty() { "index.html".to_string() } else { path };
    let file = root.join(&path);
    let inside = file.canonicalize().map(|f| f.starts_with(root)).unwrap_or(false);
    let body = if inside { std::fs::read(&file).ok().map(|b| (b, content_type(&file))) } else { None };
    let response = match body {
        Some((body, kind)) => {
            let head = format!("HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            [head.into_bytes(), body].concat()
        }
        None => b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec(),
    };
    let _ = stream.write_all(&response);
}

/// Serve the production bundle at the context's `devUrl`, where a debug build loads its pages.
fn serve_dist() {
    let context: tauri::Context<Wry> = tauri::generate_context!();
    let dev_url = context.config().build.dev_url.clone().expect("tauri.conf.json sets build.devUrl");
    let addr = format!("{}:{}", dev_url.host_str().expect("devUrl host"), dev_url.port_or_known_default().expect("devUrl port"));
    let root: PathBuf = Path::new(env!("CARGO_MANIFEST_DIR")).join("../dist").canonicalize().expect("dist/ exists: run `npm run build` first");
    assert!(root.join("index.html").is_file(), "dist/index.html exists: run `npm run build` first");
    let listener = TcpListener::bind(&addr).unwrap_or_else(|e| panic!("serve dist/ at {addr}: {e}"));
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let root = root.clone();
            std::thread::spawn(move || serve_one(stream, &root));
        }
    });
}

fn free_port() -> u16 {
    TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap().local_addr().unwrap().port()
}

/// Start the app in a child process with `remote.enabled` = `enabled` seeded in `config.json`.
fn run_case(enabled: bool) -> Result<(), String> {
    let case = if enabled { "on" } else { "off" };
    let root = std::env::temp_dir().join(format!("s30-launch-{case}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let config_dir = root.join("config").join("sg.revamp.presenter");
    std::fs::create_dir_all(&config_dir).unwrap();
    std::fs::create_dir_all(root.join("data")).unwrap();
    std::fs::create_dir_all(root.join("cache")).unwrap();
    let port = free_port();
    // The rest of the file is filled with its defaults by the app (`normalize`).
    let config = json!({"configVersion": 4, "remote": {"enabled": enabled, "port": port, "name": "revamp"}});
    std::fs::write(config_dir.join("config.json"), serde_json::to_vec_pretty(&config).unwrap()).unwrap();

    let mut child = Command::new(std::env::current_exe().unwrap())
        .env(CHILD_ENV, case)
        .env(PORT_ENV, port.to_string())
        .env("XDG_CONFIG_HOME", root.join("config"))
        .env("XDG_DATA_HOME", root.join("data"))
        .env("XDG_CACHE_HOME", root.join("cache"))
        .spawn()
        .map_err(|e| format!("start the child: {e}"))?;
    let start = Instant::now();
    let status: ExitStatus = loop {
        if let Some(s) = child.try_wait().unwrap() {
            break s;
        }
        if start.elapsed() > CHILD {
            let _ = child.kill();
            let _ = child.wait();
            let _ = std::fs::remove_dir_all(&root);
            return Err(format!("S30 WATCHDOG: the app with tablet displays {case} was still running after {CHILD:?}"));
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let _ = std::fs::remove_dir_all(&root);
    if status.success() {
        Ok(())
    } else {
        Err(format!("the app with tablet displays {case} failed: {status}"))
    }
}

// ---- the child: the real app ----

struct Child {
    app: App<Wry>,
    start: Instant,
    beat: Arc<AtomicU64>,
}

impl Child {
    fn new() -> Self {
        let mut app = revamp_presenter_lib::build_app(tauri::Builder::default()).build(tauri::generate_context!()).expect("app builds on the real runtime");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        let (start, beat) = (Instant::now(), Arc::new(AtomicU64::new(0)));
        let watched = beat.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_millis(100));
            let now = start.elapsed().as_millis() as u64;
            let last = watched.load(Ordering::SeqCst);
            if now.saturating_sub(last) > STALL.as_millis() as u64 {
                let _ = writeln!(std::io::stderr(), "S30 WATCHDOG: the main loop made no progress for {} ms (the app hangs)", now - last);
                std::process::exit(3);
            }
        });
        Child { app, start, beat }
    }

    /// One turn of the main loop. Each turn first reads `remote_status` on the main thread, as the
    /// host page's status poll does, so a status read always meets whatever `remote_apply` (the
    /// page's call at launch, on a runtime thread) is doing between two turns.
    fn tick(&mut self) {
        let _ = self.running();
        #[allow(deprecated)]
        self.app.run_iteration(|_, _| {});
        self.beat.store(self.start.elapsed().as_millis() as u64, Ordering::SeqCst);
    }

    fn pump(&mut self, for_how_long: Duration) {
        let until = Instant::now() + for_how_long;
        while Instant::now() < until {
            self.tick();
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    /// `remote_status` on the main thread, as the host page's status poll calls it.
    fn running(&self) -> bool {
        let host = self.app.get_webview_window(HOST_LABEL).expect("host window");
        let status = remote::remote_status(host.as_ref().clone(), self.app.state::<RemoteState>()).expect("the host may read the status");
        status["running"] == json!(true)
    }

    /// Run `js` (an expression) in the host page and wait for its result.
    fn eval_host(&mut self, js: &str) -> Option<String> {
        let slot: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
        let put = slot.clone();
        let host = self.app.get_webview(HOST_LABEL).expect("host page");
        host.eval_with_callback(js, move |r| *put.lock().unwrap() = Some(r)).expect("evaluate in the host page");
        let until = Instant::now() + Duration::from_secs(2);
        while Instant::now() < until {
            self.tick();
            if let Some(r) = slot.lock().unwrap().take() {
                return Some(r.trim_matches('"').to_string());
            }
            std::thread::sleep(Duration::from_millis(1));
        }
        None
    }

    fn wait_host_page(&mut self) {
        let start = Instant::now();
        loop {
            let up = self.eval_host(r#"document.querySelector('[data-rail-entry="resources"]') ? "up" : """#);
            if up.as_deref() == Some("up") {
                return;
            }
            assert!(start.elapsed() < PAGE, "the host page is not up within {PAGE:?}");
            let _ = self.running();
            self.pump(Duration::from_millis(50));
        }
    }
}

fn listening(port: u16) -> bool {
    TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, port).into(), Duration::from_millis(200)).is_ok()
}

fn child(case: &str) {
    let port: u16 = std::env::var(PORT_ENV).unwrap().parse().unwrap();
    let mut c = Child::new();
    c.pump(Duration::from_millis(200));
    c.wait_host_page();
    if case == "on" {
        let start = Instant::now();
        while !(c.running() && listening(port)) {
            assert!(start.elapsed() < SERVER, "tablet displays on: the server is not running within {SERVER:?} of the host page");
            c.pump(Duration::from_millis(50));
        }
        // The main loop goes on while the page keeps polling the status.
        for _ in 0..20 {
            c.pump(Duration::from_millis(50));
            assert!(c.running(), "the server keeps running");
        }
        assert!(c.eval_host(r#""alive""#).as_deref() == Some("alive"), "the host page still answers");
    } else {
        for _ in 0..40 {
            c.pump(Duration::from_millis(50));
            assert!(!c.running(), "tablet displays off: nothing started");
        }
        assert!(!listening(port), "tablet displays off: nothing listens on the configured port");
        assert!(c.eval_host(r#""alive""#).as_deref() == Some("alive"), "the host page still answers");
    }
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}

// S30 launch hang (US-053-AC1, US-050-AC1)
fn s30_launch_with_tablet_displays_on_keeps_the_main_loop_running_and_starts_the_server() -> Result<(), String> {
    run_case(true)
}

// S30 launch hang (US-053-AC1, US-050-AC1)
fn s30_launch_with_tablet_displays_off_keeps_the_main_loop_running_and_opens_no_socket() -> Result<(), String> {
    run_case(false)
}

fn main() {
    if let Ok(case) = std::env::var(CHILD_ENV) {
        child(&case);
        return;
    }
    serve_dist();
    let cases: [(&str, fn() -> Result<(), String>); 2] = [
        ("s30_launch_with_tablet_displays_on_keeps_the_main_loop_running_and_starts_the_server", s30_launch_with_tablet_displays_on_keeps_the_main_loop_running_and_starts_the_server),
        ("s30_launch_with_tablet_displays_off_keeps_the_main_loop_running_and_opens_no_socket", s30_launch_with_tablet_displays_off_keeps_the_main_loop_running_and_opens_no_socket),
    ];
    let mut failed = Vec::new();
    for (name, case) in cases {
        match case() {
            Ok(()) => println!("test {name} ... ok"),
            Err(e) => {
                println!("test {name} ... FAILED\n  {e}");
                failed.push(name);
            }
        }
    }
    if failed.is_empty() {
        println!("test result: ok. 2 passed; 0 failed");
        std::process::exit(0);
    }
    println!("test result: FAILED. {} passed; {} failed", 2 - failed.len(), failed.len());
    std::process::exit(1);
}
