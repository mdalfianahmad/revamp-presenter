//! US-049-AC4 on the real runtime (Wry + WebKitGTK): the host window cannot be resized below
//! 1024x600. Needs a display: CI runs it under `xvfb-run`. Custom harness (`harness = false`)
//! because GTK must run on the main thread. With no display this test FAILS; it never skips.
//!
//! It exercises the path the shipped app uses: the app is built by `build_app` with the real
//! context, the host window loads the production web bundle (`dist/`, built by `npm run build`
//! before this test in CI), and the page itself sets the minimum through the bridge
//! (`setMinWindowSize` in `src/platform/tauri.ts`, Tauri's `set_min_size` over IPC). The test
//! only observes: it asks the host window for 800x500 and reads the inner size it reports.
//!
//! A debug test build does not embed `dist/`: Tauri loads the configured `devUrl` instead. So
//! this test serves `dist/` at that URL itself (a few lines of std HTTP below) rather than
//! needing Vite. The page code, the bridge and the IPC path are the shipped ones.

use presenter_core::windows::HOST_LABEL;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{App, LogicalSize, Manager, WebviewWindow, Wry};

/// The criterion's limit, in logical pixels (PRD US-049-AC4).
const MIN_WIDTH: f64 = 1024.0;
const MIN_HEIGHT: f64 = 600.0;
/// The size the test asks for: below the limit in both dimensions.
const SMALL: (f64, f64) = (800.0, 500.0);
/// A size above the limit, distinct from the start size, used to prove each resize is observed.
const PROBE: (f64, f64) = (1100.0, 700.0);
const DEADLINE: Duration = Duration::from_secs(30);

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
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    }
}

fn serve_one(mut stream: TcpStream, root: &Path) {
    let mut line = String::new();
    let mut reader = BufReader::new(stream.try_clone().expect("clone stream"));
    if reader.read_line(&mut line).is_err() {
        return;
    }
    // Drain the request headers.
    loop {
        let mut header = String::new();
        match reader.read_line(&mut header) {
            Ok(0) | Err(_) => break,
            Ok(_) if header == "\r\n" || header == "\n" => break,
            Ok(_) => {}
        }
    }
    let target = line.split_whitespace().nth(1).unwrap_or("/");
    let path = target
        .split(['?', '#'])
        .next()
        .unwrap_or("/")
        .trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    let file = root.join(path);
    let inside = file
        .canonicalize()
        .map(|f| f.starts_with(root))
        .unwrap_or(false);
    let response = match (inside, std::fs::read(&file)) {
        (true, Ok(body)) => {
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                content_type(&file),
                body.len()
            );
            [head.into_bytes(), body].concat()
        }
        _ => b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec(),
    };
    let _ = stream.write_all(&response);
}

/// Serve the production bundle at the context's `devUrl`, where a debug build loads its pages.
fn serve_dist(context: &tauri::Context<Wry>) {
    let dev_url = context
        .config()
        .build
        .dev_url
        .clone()
        .expect("tauri.conf.json sets build.devUrl");
    let addr = format!(
        "{}:{}",
        dev_url.host_str().expect("devUrl host"),
        dev_url.port_or_known_default().expect("devUrl port")
    );
    let root: PathBuf = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../dist")
        .canonicalize()
        .expect("dist/ exists: run `npm run build` first");
    assert!(
        root.join("index.html").is_file(),
        "dist/index.html exists: run `npm run build` first"
    );
    let listener =
        TcpListener::bind(&addr).unwrap_or_else(|e| panic!("serve dist/ at {addr}: {e}"));
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let root = root.clone();
            std::thread::spawn(move || serve_one(stream, &root));
        }
    });
}

fn pump(app: &mut App<Wry>, for_how_long: Duration) {
    let until = Instant::now() + for_how_long;
    while Instant::now() < until {
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        std::thread::sleep(Duration::from_millis(10));
    }
}

fn logical_inner(window: &WebviewWindow<Wry>) -> (f64, f64) {
    let scale = window.scale_factor().expect("scale factor");
    let size = window
        .inner_size()
        .expect("inner size")
        .to_logical::<f64>(scale);
    (size.width, size.height)
}

/// Ask for `size` and pump until the reported inner size moves away from `from`, or time runs out.
fn resize_and_observe(
    app: &mut App<Wry>,
    window: &WebviewWindow<Wry>,
    size: (f64, f64),
    from: (f64, f64),
) -> Option<(f64, f64)> {
    window
        .set_size(LogicalSize::new(size.0, size.1))
        .expect("request resize");
    let until = Instant::now() + Duration::from_secs(3);
    while Instant::now() < until {
        pump(app, Duration::from_millis(50));
        let now = logical_inner(window);
        if now != from {
            return Some(now);
        }
    }
    None
}

// US-049-AC4
fn us_049_ac4_host_window_cannot_be_resized_below_1024x600() {
    let context = tauri::generate_context!();
    serve_dist(&context);
    let loaded = Arc::new(AtomicBool::new(false));
    let loaded_flag = loaded.clone();
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default())
        // Observation only: the app sets no page-load handler of its own.
        .on_page_load(move |webview, payload| {
            if webview.label() == HOST_LABEL
                && matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
            {
                loaded_flag.store(true, Ordering::SeqCst);
            }
        })
        .build(context)
        .expect("app builds on the real runtime");

    let start = Instant::now();
    while !loaded.load(Ordering::SeqCst) {
        assert!(
            start.elapsed() < DEADLINE,
            "the host page did not finish loading within {DEADLINE:?}"
        );
        pump(&mut app, Duration::from_millis(50));
    }
    let host = app
        .get_webview_window(HOST_LABEL)
        .expect("host window exists after start");

    // The page sets the minimum shortly after it loads (a React effect calling the bridge).
    // Each round: resize to PROBE (above the limit) and see it reported, so the next request's
    // result is a fresh observation; then ask for SMALL and read what the window reports.
    let mut last = None;
    while start.elapsed() < DEADLINE {
        let before = logical_inner(&host);
        if before != PROBE {
            let at_probe = resize_and_observe(&mut app, &host, PROBE, before);
            assert_eq!(
                at_probe,
                Some(PROBE),
                "the window reports a resize to {PROBE:?} (resizes are observable)"
            );
        }
        let after = resize_and_observe(&mut app, &host, SMALL, PROBE);
        last = after;
        if let Some((w, h)) = after {
            if w >= MIN_WIDTH && h >= MIN_HEIGHT {
                println!("asked the host window for {SMALL:?}; its inner size is {w}x{h}");
                return;
            }
        }
        pump(&mut app, Duration::from_millis(200));
    }
    panic!(
        "asked the host window for {SMALL:?}; its inner size is {last:?}, below the {MIN_WIDTH}x{MIN_HEIGHT} minimum"
    );
}

fn main() {
    us_049_ac4_host_window_cannot_be_resized_below_1024x600();
    println!("test us_049_ac4_host_window_cannot_be_resized_below_1024x600 ... ok");
    println!("test result: ok. 1 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
