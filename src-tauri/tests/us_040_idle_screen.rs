//! US-040-AC3 on the real runtime (Wry + WebKitGTK): after "Idle screen" is changed in the
//! Settings card of the real host page, the real audience page shows the new idle screen within
//! 500 ms. Needs a display: CI runs it under `xvfb-run`. Custom harness (`harness = false`)
//! because GTK must run on the main thread. With no display this test FAILS; it never skips.
//!
//! Whole shipped path: the app is built by `build_app` with the real context; both windows load
//! the production web bundle (`dist/`, built by `npm run build` before this test in CI); the
//! host page's Display card saves `idle.screen` through the real config store and the presenting
//! provider publishes it over IPC (`presenting_publish`); the audience page receives it and
//! renders it. The test only drives the host page (it sets the select as a person would, with a
//! `change` event) and reads the audience page's DOM. The time is measured in Rust from before
//! the change is sent to the host page until the audience page is seen showing it, so the
//! figure includes the test's own script round trips: it is an upper bound.
//!
//! A debug test build does not embed `dist/`: Tauri loads the configured `devUrl` instead. So
//! this test serves `dist/` at that URL itself (the same few lines of std HTTP as
//! `us_049_min_window_size.rs`) rather than needing Vite.
//!
//! The config file is the app's real one in the app config folder; the test puts the idle
//! screen back to what it found.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Manager, WebviewWindow, Wry};

/// The criterion's limit (PRD US-040-AC3).
const LIMIT: Duration = Duration::from_millis(500);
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

/// Run `js` (an expression) in `window` and wait for its JSON result.
fn eval(app: &mut App<Wry>, window: &WebviewWindow<Wry>, js: &str) -> Option<String> {
    let slot: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let put = slot.clone();
    window
        .eval_with_callback(js, move |r| *put.lock().unwrap() = Some(r))
        .expect("evaluate a script");
    let until = Instant::now() + Duration::from_secs(2);
    while Instant::now() < until {
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        if let Some(r) = slot.lock().unwrap().take() {
            return Some(r);
        }
        std::thread::sleep(Duration::from_millis(1));
    }
    None
}

/// What the audience page shows when idle: the logo file of its plate, "none" for the black idle
/// screen, or "" when it shows anything else (or is not loaded yet).
const AUDIENCE_IDLE: &str = r#"(() => {
  if (!document.querySelector('[data-audience-screen="idle"]')) return "";
  const img = document.querySelector("[data-audience-plate] img");
  if (!img) return document.querySelector("[data-audience-plate]") ? "" : "none";
  return img.getAttribute("src") || "";
})()"#;

/// The host's idle-screen select value once the Settings card is open ("" until then).
const HOST_OPEN_SETTINGS: &str = r#"(() => {
  const s = document.querySelector('[data-field="idle-screen"]');
  if (s) return s.value;
  const rail = document.querySelector('[data-rail="settings"]');
  if (rail) rail.click();
  return "";
})()"#;

/// Choose `value` in the host's idle-screen select as a person would (React listens to `change`).
fn host_choose(value: &str) -> String {
    format!(
        r#"(() => {{
  const s = document.querySelector('[data-field="idle-screen"]');
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
  set.call(s, "{value}");
  s.dispatchEvent(new Event("change", {{ bubbles: true }}));
  return true;
}})()"#
    )
}

fn shows(seen: &str, screen: &str) -> bool {
    let seen = seen.trim_matches('"');
    if screen == "none" {
        seen == "none"
    } else {
        seen.contains(&format!("/{screen}-")) || seen.contains(&format!("/{screen}."))
    }
}

/// Poll the audience page until it shows `screen` or `limit` passes; the time it took, if seen.
fn audience_shows_within(
    app: &mut App<Wry>,
    screen: &str,
    limit: Duration,
    since: Instant,
) -> Option<Duration> {
    while since.elapsed() < limit {
        let audience = app
            .get_webview_window(AUDIENCE_LABEL)
            .expect("audience window");
        if let Some(seen) = eval(app, &audience, AUDIENCE_IDLE) {
            if shows(&seen, screen) {
                return Some(since.elapsed());
            }
        }
    }
    None
}

// US-040-AC3
fn us_040_ac3_audience_idle_screen_changes_within_500_ms_of_the_choice_in_settings() {
    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default())
        .build(context)
        .expect("app builds on the real runtime");
    let start = Instant::now();
    pump(&mut app, Duration::from_millis(200));

    // The host page opens Settings and reports the saved idle screen.
    let host = app.get_webview_window(HOST_LABEL).expect("host window");
    let found = loop {
        assert!(
            start.elapsed() < DEADLINE,
            "the host page did not show the Display card within {DEADLINE:?}"
        );
        if let Some(v) = eval(&mut app, &host, HOST_OPEN_SETTINGS) {
            let v = v.trim_matches('"').to_string();
            if !v.is_empty() {
                break v;
            }
        }
        pump(&mut app, Duration::from_millis(50));
    };
    // The audience page shows that idle screen first (so the probe is seen to work).
    assert!(
        audience_shows_within(&mut app, &found, DEADLINE, start).is_some(),
        "the audience page shows the saved idle screen {found:?} at start"
    );

    let choices: Vec<&str> = ["btb", "none", "relite"]
        .into_iter()
        .filter(|c| *c != found)
        .collect();
    for choice in choices.iter().copied().chain([found.as_str()]) {
        let asked = Instant::now();
        eval(&mut app, &host, &host_choose(choice)).expect("the host page ran the choice");
        let took = audience_shows_within(&mut app, choice, Duration::from_secs(3), asked);
        match took {
            Some(t) => {
                println!(
                    "idle screen {choice}: the audience page showed it {} ms after the choice",
                    t.as_millis()
                );
                if choice != found {
                    assert!(
                        t <= LIMIT,
                        "idle screen {choice}: the audience page changed after {} ms, over {} ms",
                        t.as_millis(),
                        LIMIT.as_millis()
                    );
                }
            }
            None => panic!("idle screen {choice}: the audience page did not change within 3 s"),
        }
    }
    // Let the last save (the original value back) reach the file.
    pump(&mut app, Duration::from_millis(500));
}

fn main() {
    us_040_ac3_audience_idle_screen_changes_within_500_ms_of_the_choice_in_settings();
    println!("test us_040_ac3_audience_idle_screen_changes_within_500_ms_of_the_choice_in_settings ... ok");
    println!("test result: ok. 1 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
