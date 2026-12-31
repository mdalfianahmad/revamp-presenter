//! US-027-AC1 on the real runtime (Wry + WebKitGTK) and the real Linux opener: clicking the
//! Tanzil link in the About card of the real host page opens `https://tanzil.net` in the
//! system's default web browser. Needs a display: CI runs it under `xvfb-run`. Custom harness
//! (`harness = false`) because GTK must run on the main thread. With no display, or with no
//! `xdg-open` / `xdg-mime` on the machine, this test FAILS; it never skips.
//!
//! The mechanism is the one the shipped command uses on Linux (`src-tauri/src/open_external.rs`
//! starts `xdg-open <link>`). With no desktop environment, `xdg-open` (xdg-utils) takes its
//! generic path: it asks `xdg-mime query default x-scheme-handler/https` for the default
//! handler of https links and runs that desktop entry's `Exec` line. So the test registers a
//! recording program as the system default web browser the standard way: a desktop entry in a
//! temporary `XDG_DATA_HOME/applications`, made the default `x-scheme-handler/https` handler with
//! `xdg-mime default` (which writes `XDG_CONFIG_HOME/mimeapps.list`). `BROWSER` is set to a second
//! recorder, so a link that reached the browser through the `BROWSER` fallback instead of the
//! default handler is seen and fails the test (and no real browser on the machine is started).
//!
//! Whole shipped path: the app is built by `build_app` with the real context; the host page
//! loads the production web bundle (`dist/`, built by `npm run build` before this test in CI);
//! the test opens Settings and clicks the link in the real About card, as a person would. The
//! page cancels the webview navigation and calls the bridge (`openExternal`), which invokes the
//! `open_external` command over IPC with the host capability; the command starts `xdg-open`.
//! The test only clicks and observes.
//!
//! Not observable here: macOS (`open`) and Windows (`explorer`) dispatch. The PRD does not mark
//! US-027-AC1 `[manual]`, so this Linux real-mechanism test is the evidence for it.
//!
//! A debug test build does not embed `dist/`: Tauri loads the configured `devUrl` instead. So
//! this test serves `dist/` at that URL itself (the same few lines of std HTTP as
//! `us_040_idle_screen.rs`) rather than needing Vite. The temporary XDG folders also hold the
//! app's config and data for this run, so the person's own files are not touched.

use presenter_core::windows::HOST_LABEL;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Manager, WebviewWindow, Wry};

/// The link of the credit (PRD US-027-AC1).
const TANZIL: &str = "https://tanzil.net";
/// The desktop entry registered as the default browser.
const DESKTOP_ID: &str = "revamp-test-browser.desktop";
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
        "txt" => "text/plain; charset=utf-8",
        "csv" => "text/csv; charset=utf-8",
        "xml" => "application/xml",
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
    let path = target.split(['?', '#']).next().unwrap_or("/").trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    let file = root.join(path);
    let inside = file.canonicalize().map(|f| f.starts_with(root)).unwrap_or(false);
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
    let dev_url = context.config().build.dev_url.clone().expect("tauri.conf.json sets build.devUrl");
    let addr = format!(
        "{}:{}",
        dev_url.host_str().expect("devUrl host"),
        dev_url.port_or_known_default().expect("devUrl port")
    );
    let root: PathBuf = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../dist")
        .canonicalize()
        .expect("dist/ exists: run `npm run build` first");
    assert!(root.join("index.html").is_file(), "dist/index.html exists: run `npm run build` first");
    let listener = TcpListener::bind(&addr).unwrap_or_else(|e| panic!("serve dist/ at {addr}: {e}"));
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
    window.eval_with_callback(js, move |r| *put.lock().unwrap() = Some(r)).expect("evaluate a script");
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

/// Opens Settings in the host page; once the About card's Tanzil link is there, its href.
const HOST_FIND_LINK: &str = r#"(() => {
  const a = document.querySelector('[data-card="about"] [data-credit="text"] a');
  if (a) return a.getAttribute("href");
  const next = document.querySelector('[data-tab="about"]') || document.querySelector('[data-rail="settings"]');
  if (next) next.click();
  return "";
})()"#;

/// Clicks the Tanzil link as a person would (a real click event on the anchor).
const HOST_CLICK_LINK: &str = r#"(() => {
  const a = document.querySelector('[data-card="about"] [data-credit="text"] a');
  a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
  return location.href;
})()"#;

/// A recording program: writes each argument it was started with on its own line.
fn write_recorder(path: &Path, record: &Path) {
    use std::os::unix::fs::PermissionsExt;
    std::fs::write(path, format!("#!/bin/sh\nprintf '%s\\n' \"$@\" > '{}'\n", record.display())).expect("write recorder");
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).expect("make recorder executable");
}

fn run(program: &str, args: &[&str]) -> String {
    let out = Command::new(program)
        .args(args)
        .output()
        .unwrap_or_else(|e| panic!("{program} must be installed (xdg-utils, the Linux opener the app uses): {e}"));
    assert!(out.status.success(), "{program} {args:?} failed: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).into_owned()
}

/// Make the recorder the system's default web browser through XDG, in temporary folders.
/// Returns (the file the default browser writes, the file the `BROWSER` fallback writes).
fn register_default_browser(root: &Path) -> (PathBuf, PathBuf) {
    let data = root.join("data");
    let config = root.join("config");
    std::fs::create_dir_all(data.join("applications")).unwrap();
    std::fs::create_dir_all(&config).unwrap();
    let opened = root.join("default-browser-got.txt");
    let fallback = root.join("browser-variable-got.txt");
    let recorder = root.join("recording-browser.sh");
    let fallback_recorder = root.join("browser-variable.sh");
    write_recorder(&recorder, &opened);
    write_recorder(&fallback_recorder, &fallback);
    std::fs::write(
        data.join("applications").join(DESKTOP_ID),
        format!(
            "[Desktop Entry]\nType=Application\nName=Recording browser\nExec={} %u\nMimeType=x-scheme-handler/http;x-scheme-handler/https;\n",
            recorder.display()
        ),
    )
    .unwrap();
    // Set before any thread starts (custom harness, main thread): every child inherits them.
    std::env::set_var("XDG_DATA_HOME", &data);
    std::env::set_var("XDG_CONFIG_HOME", &config);
    // No desktop environment: xdg-open's generic path, as on a bare X session.
    std::env::set_var("XDG_CURRENT_DESKTOP", "X-Generic");
    std::env::set_var("BROWSER", &fallback_recorder);
    run("xdg-mime", &["default", DESKTOP_ID, "x-scheme-handler/https"]);
    let default = run("xdg-mime", &["query", "default", "x-scheme-handler/https"]);
    assert_eq!(default.trim_end(), DESKTOP_ID, "the recorder is the default https handler");
    assert!(
        std::env::var_os("DISPLAY").is_some_and(|d| !d.is_empty()),
        "a display is needed (run under xvfb-run)"
    );
    (opened, fallback)
}

// US-027-AC1
fn us_027_ac1_the_tanzil_link_opens_in_the_system_default_browser() {
    let root = std::env::temp_dir().join(format!("us-027-browser-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let (opened, fallback) = register_default_browser(&root);

    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default())
        .build(context)
        .expect("app builds on the real runtime");
    let start = Instant::now();
    pump(&mut app, Duration::from_millis(200));

    let host = app.get_webview_window(HOST_LABEL).expect("host window");
    let href = loop {
        assert!(start.elapsed() < DEADLINE, "the About card's Tanzil link did not appear within {DEADLINE:?}");
        if let Some(v) = eval(&mut app, &host, HOST_FIND_LINK) {
            let v = v.trim_matches('"').to_string();
            if !v.is_empty() {
                break v;
            }
        }
        pump(&mut app, Duration::from_millis(50));
    };
    assert_eq!(href, TANZIL, "the credit links to Tanzil");
    assert!(!opened.exists(), "nothing opened before the click");

    let before = eval(&mut app, &host, HOST_CLICK_LINK).expect("the host page ran the click");
    let clicked = Instant::now();
    let got = loop {
        if let Ok(text) = std::fs::read_to_string(&opened) {
            if text.ends_with('\n') {
                break Some(text);
            }
        }
        if clicked.elapsed() > Duration::from_secs(10) {
            break None;
        }
        pump(&mut app, Duration::from_millis(50));
    };
    let got = got.unwrap_or_else(|| {
        panic!(
            "the default browser registered through XDG was not started within 10 s of the click (BROWSER fallback got: {:?})",
            std::fs::read_to_string(&fallback).ok()
        )
    });
    println!("the default browser was started {} ms after the click", clicked.elapsed().as_millis());
    assert_eq!(got, format!("{TANZIL}\n"), "the default browser receives exactly the link, as its one argument");
    assert!(!fallback.exists(), "the link went through the default handler, not the BROWSER fallback");

    // The app's own window did not navigate away.
    pump(&mut app, Duration::from_millis(300));
    let after = eval(&mut app, &host, "location.href").expect("the host page answers");
    assert_eq!(after, before, "the host page stays on the app");
    assert!(!after.contains("tanzil"), "the host page did not load the link");
    let _ = std::fs::remove_dir_all(&root);
}

fn main() {
    us_027_ac1_the_tanzil_link_opens_in_the_system_default_browser();
    println!("test us_027_ac1_the_tanzil_link_opens_in_the_system_default_browser ... ok");
    println!("test result: ok. 1 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
