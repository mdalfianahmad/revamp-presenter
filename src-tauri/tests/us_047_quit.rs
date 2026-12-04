//! US-047 on the real runtime (Wry + WebKitGTK, under `xvfb-run` in CI): closing the host window
//! while idle quits and closes the audience window (AC1); while live or black it asks first and
//! Cancel changes nothing (AC2); the fullscreen audience window has no close control and refuses a
//! close request (AC4); after a forced kill while live the next start is idle with the saved
//! config untouched (AC6). Custom harness (`harness = false`): GTK runs on the main thread, and an
//! app that has exited cannot be built again in the same process, so `main` runs each scenario as
//! a child process (this same binary with `US047_SCENARIO` set) and reads what it prints. With no
//! display this test FAILS; it never skips.
//!
//! Whole shipped path: `build_app` with the real context; both windows load the production bundle
//! (`dist/`, served at `devUrl` as in `us_040_idle_screen.rs`); the host page goes live through
//! the Quran view's real "Send to screen" and answers the quit question through its real buttons.
//! The app's data and config folders are temporary (`XDG_DATA_HOME`, `XDG_CONFIG_HOME`).

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::lifecycle::presenting_now;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Listener, Manager, RunEvent, WebviewWindow, Wry};

const DEADLINE: Duration = Duration::from_secs(40);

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
        "txt" | "csv" | "xml" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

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

/// What the run loop reported: an exit request (with its code) and the end of the loop.
#[derive(Default)]
struct Seen {
    exit_requested: Option<Option<i32>>,
}

fn say(line: &str) {
    println!("{line}");
    let _ = std::io::stdout().flush();
}

fn pump(app: &mut App<Wry>, seen: &Arc<Mutex<Seen>>, for_how_long: Duration) {
    let until = Instant::now() + for_how_long;
    while Instant::now() < until {
        let s = seen.clone();
        #[allow(deprecated)]
        app.run_iteration(move |_, event| {
            if let RunEvent::ExitRequested { code, .. } = event {
                let mut seen = s.lock().unwrap();
                if seen.exit_requested.is_none() {
                    say(&format!("EXIT_REQUESTED {code:?}"));
                }
                seen.exit_requested = Some(code);
            }
        });
        std::thread::sleep(Duration::from_millis(10));
    }
}

/// Run `js` (an expression) in `window` and wait for its JSON result.
fn eval(app: &mut App<Wry>, seen: &Arc<Mutex<Seen>>, window: &WebviewWindow<Wry>, js: &str) -> Option<String> {
    let slot: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let put = slot.clone();
    window.eval_with_callback(js, move |r| *put.lock().unwrap() = Some(r)).ok()?;
    let until = Instant::now() + Duration::from_secs(2);
    while Instant::now() < until {
        pump(app, seen, Duration::from_millis(5));
        if let Some(r) = slot.lock().unwrap().take() {
            return Some(r.trim_matches('"').to_string());
        }
    }
    None
}

fn wait_for(app: &mut App<Wry>, seen: &Arc<Mutex<Seen>>, label: &str, js: &str, what: &str) -> String {
    let start = Instant::now();
    loop {
        assert!(start.elapsed() < DEADLINE, "{what}: not seen within {DEADLINE:?}");
        let window = app.get_webview_window(label).unwrap_or_else(|| panic!("{label} window"));
        if let Some(v) = eval(app, seen, &window, js) {
            if !v.is_empty() && v != "null" {
                return v;
            }
        }
        pump(app, seen, Duration::from_millis(50));
    }
}

const HOST_UP: &str = r#"document.querySelector('[data-rail="quran"]') ? "up" : """#;

/// Open the Quran view, load Al-Mulk, press Send to screen ("sent" once pressed).
const HOST_SEND: &str = r#"(() => {
  const chip = Array.from(document.querySelectorAll("[data-quran-chips] button")).find((b) => / 67$/.test(b.textContent || ""));
  if (!chip) { const rail = document.querySelector('[data-rail="quran"]'); if (rail) rail.click(); return ""; }
  if (chip.getAttribute("aria-pressed") !== "true") { chip.click(); return ""; }
  const send = document.querySelector("[data-send-to-screen] button");
  if (!send) return "";
  send.click();
  return "sent";
})()"#;

const HOST_BLACK: &str = r#"(() => { const b = document.querySelector('button[data-rail="black"]'); if (!b || b.disabled) return ""; b.click(); return "pressed"; })()"#;

/// The quit question's text, or "none".
const HOST_QUESTION: &str = r#"(() => { const q = document.querySelector("[data-quit-confirm] [role=alertdialog]"); return q ? q.querySelector("p").textContent : "none"; })()"#;

fn host_answer(button: &str) -> String {
    format!(
        r#"(() => {{ const b = Array.from(document.querySelectorAll("[data-quit-confirm] button")).find((x) => x.textContent === "{button}"); if (!b) return ""; b.click(); return "clicked"; }})()"#
    )
}

fn audience_mode(app: &App<Wry>) -> Option<String> {
    presenting_now(app.handle()).and_then(|s| s.get("audience").and_then(|a| a.as_str()).map(str::to_string))
}

fn wait_mode(app: &mut App<Wry>, seen: &Arc<Mutex<Seen>>, mode: &str) {
    let start = Instant::now();
    while audience_mode(app).as_deref() != Some(mode) {
        assert!(start.elapsed() < DEADLINE, "presenting state did not become {mode}");
        pump(app, seen, Duration::from_millis(50));
    }
}

/// Build the app, serve the bundle and wait for the host page; also report the audience window's end.
fn start() -> (App<Wry>, Arc<Mutex<Seen>>) {
    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default()).build(context).expect("app builds on the real runtime");
    let seen = Arc::new(Mutex::new(Seen::default()));
    pump(&mut app, &seen, Duration::from_millis(200));
    wait_for(&mut app, &seen, HOST_LABEL, HOST_UP, "the host page");
    // The host publishes the state it starts with.
    let started = Instant::now();
    while presenting_now(app.handle()).is_none() {
        assert!(started.elapsed() < DEADLINE, "the host page published no state");
        pump(&mut app, &seen, Duration::from_millis(50));
    }
    let audience = app.get_webview_window(AUDIENCE_LABEL).expect("the audience window is open at start");
    audience.on_window_event(|e| {
        if let tauri::WindowEvent::Destroyed = e {
            say("AUDIENCE_DESTROYED");
        }
    });
    (app, seen)
}

/// AC1: idle, close the host window: the app exits with code 0 and the audience window goes.
fn scenario_idle_close() {
    let (mut app, seen) = start();
    assert_eq!(audience_mode(&app).as_deref(), Some("idle"));
    app.get_webview_window(HOST_LABEL).unwrap().close().expect("close request");
    pump(&mut app, &seen, Duration::from_secs(5));
    assert_eq!(seen.lock().unwrap().exit_requested, Some(Some(0)), "the app was asked to exit with code 0");
    assert!(app.get_webview_window(AUDIENCE_LABEL).is_none(), "the audience window is closed");
    say("SCENARIO_OK");
}

/// AC2: live, then black: closing the host asks; Cancel keeps everything; Quit exits.
fn scenario_live_close() {
    let (mut app, seen) = start();
    wait_for(&mut app, &seen, HOST_LABEL, HOST_SEND, "Send to screen from the Quran view");
    wait_mode(&mut app, &seen, "live");
    for mode in ["live", "black"] {
        if mode == "black" {
            wait_for(&mut app, &seen, HOST_LABEL, HOST_BLACK, "the Black button");
            wait_mode(&mut app, &seen, "black");
        }
        pump(&mut app, &seen, Duration::from_millis(300));
        let before = presenting_now(app.handle());
        app.get_webview_window(HOST_LABEL).unwrap().close().expect("close request");
        let question = wait_for(&mut app, &seen, HOST_LABEL, &format!("(() => {{ const t = {HOST_QUESTION}; return t === \"none\" ? \"\" : t; }})()"), "the quit question");
        assert_eq!(question, "A presentation is live. Quit anyway?", "{mode}");
        assert!(seen.lock().unwrap().exit_requested.is_none(), "{mode}: no exit before the answer");
        assert!(app.get_webview_window(HOST_LABEL).is_some() && app.get_webview_window(AUDIENCE_LABEL).is_some(), "{mode}: both windows stay");
        wait_for(&mut app, &seen, HOST_LABEL, &host_answer("Cancel"), "Cancel");
        pump(&mut app, &seen, Duration::from_millis(500));
        let host = app.get_webview_window(HOST_LABEL).expect("host window stays");
        assert_eq!(eval(&mut app, &seen, &host, HOST_QUESTION).as_deref(), Some("none"), "{mode}: the question is gone");
        assert_eq!(presenting_now(app.handle()), before, "{mode}: Cancel kept the presenting state exactly");
        assert!(app.get_webview_window(AUDIENCE_LABEL).is_some(), "{mode}: the audience window stays");
        assert!(seen.lock().unwrap().exit_requested.is_none(), "{mode}: Cancel does not quit");
        say(&format!("CANCEL_OK {mode}"));
    }
    app.get_webview_window(HOST_LABEL).unwrap().close().expect("close request");
    wait_for(&mut app, &seen, HOST_LABEL, &host_answer("Quit"), "Quit");
    pump(&mut app, &seen, Duration::from_secs(5));
    assert_eq!(seen.lock().unwrap().exit_requested, Some(Some(0)), "Quit exits with code 0");
    assert!(app.get_webview_window(AUDIENCE_LABEL).is_none(), "the audience window is closed");
    say("SCENARIO_OK");
}

/// AC4: the fullscreen audience window has no title bar and a close request leaves it open
/// without telling the host it was closed.
fn scenario_fullscreen_close() {
    let (mut app, seen) = start();
    let monitor = app.get_webview_window(HOST_LABEL).unwrap().current_monitor().unwrap().expect("a monitor");
    let spec = revamp_presenter_lib::windows::AudienceSpec::Fullscreen { x: monitor.position().x, y: monitor.position().y };
    let guard = app.state::<revamp_presenter_lib::windows::AudienceGuard>();
    revamp_presenter_lib::windows::apply_audience(app.handle(), &guard, &spec).expect("fullscreen audience");
    pump(&mut app, &seen, Duration::from_millis(500));
    let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
    assert!(!audience.is_decorated().unwrap(), "the fullscreen audience window has no title bar, so no close control");
    let told = Arc::new(AtomicBool::new(false));
    let t = told.clone();
    app.listen_any(revamp_presenter_lib::windows::AUDIENCE_CLOSED_EVENT, move |_| t.store(true, Ordering::SeqCst));
    audience.close().expect("close request (as Alt+F4 would send)");
    pump(&mut app, &seen, Duration::from_secs(1));
    assert!(app.get_webview_window(AUDIENCE_LABEL).is_some(), "the fullscreen audience window is still open");
    assert!(!told.load(Ordering::SeqCst), "the host was not told the audience window was closed");
    assert!(seen.lock().unwrap().exit_requested.is_none());
    say("SCENARIO_OK");
}

/// AC6, first run: go live, say so, then wait to be killed.
fn scenario_live_then_killed() {
    let (mut app, seen) = start();
    wait_for(&mut app, &seen, HOST_LABEL, HOST_SEND, "Send to screen from the Quran view");
    wait_mode(&mut app, &seen, "live");
    pump(&mut app, &seen, Duration::from_millis(500));
    say("LIVE");
    loop {
        pump(&mut app, &seen, Duration::from_millis(100));
    }
}

/// AC6, next start: idle, nothing live, on both pages.
fn scenario_after_kill() {
    let (mut app, seen) = start();
    pump(&mut app, &seen, Duration::from_millis(500));
    let state = presenting_now(app.handle()).expect("state published");
    assert_eq!(state["audience"], "idle", "{state}");
    assert!(state["live"].is_null(), "no live content: {state}");
    wait_for(&mut app, &seen, AUDIENCE_LABEL, r#"document.querySelector('[data-audience-screen="idle"]') ? "idle" : """#, "the audience idle screen");
    say("SCENARIO_OK");
}

fn run_child(name: &str, root: &Path) -> (bool, Vec<String>) {
    let mut child = Command::new(std::env::current_exe().unwrap())
        .env("US047_SCENARIO", name)
        .env("XDG_DATA_HOME", root.join("data"))
        .env("XDG_CONFIG_HOME", root.join("config"))
        .stdout(Stdio::piped())
        .spawn()
        .expect("start the scenario");
    let out = child.stdout.take().unwrap();
    let lines = Arc::new(Mutex::new(Vec::<String>::new()));
    let l = lines.clone();
    let reader = std::thread::spawn(move || {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            l.lock().unwrap().push(line);
        }
    });
    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().unwrap() {
            break Some(status);
        }
        if name == "live-then-killed" && lines.lock().unwrap().iter().any(|l| l == "LIVE") {
            // A forced kill (SIGKILL on Linux): nothing in the app runs after it.
            child.kill().expect("kill");
            child.wait().unwrap();
            break None;
        }
        if start.elapsed() > Duration::from_secs(120) {
            child.kill().ok();
            child.wait().ok();
            panic!("scenario {name} did not finish: {:?}", lines.lock().unwrap());
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    reader.join().ok();
    let lines = lines.lock().unwrap().clone();
    (status.map(|s| s.success()).unwrap_or(true), lines)
}

fn files_under(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else { return vec![] };
    entries.flatten().flat_map(|e| if e.path().is_dir() { files_under(&e.path()) } else { vec![e.path()] }).collect()
}

fn config_file(root: &Path) -> PathBuf {
    files_under(&root.join("config")).into_iter().find(|p| p.file_name().is_some_and(|n| n == "config.json")).expect("config.json was saved")
}

fn check(name: &str, root: &Path, expect: &[&str]) {
    let (ok, lines) = run_child(name, root);
    for want in expect {
        assert!(lines.iter().any(|l| l == want), "scenario {name}: expected the line {want:?}; saw {lines:?}");
    }
    assert!(ok, "scenario {name} exited with an error: {lines:?}");
    println!("scenario {name}: {lines:?}");
}

// US-047-AC1
fn us_047_ac1_closing_the_host_while_idle_quits_and_closes_the_audience_window(root: &Path) {
    check("idle-close", root, &["EXIT_REQUESTED Some(0)", "AUDIENCE_DESTROYED", "SCENARIO_OK"]);
}

// US-047-AC2
fn us_047_ac2_closing_the_host_while_live_or_black_asks_and_cancel_keeps_everything(root: &Path) {
    check("live-close", root, &["CANCEL_OK live", "CANCEL_OK black", "EXIT_REQUESTED Some(0)", "AUDIENCE_DESTROYED", "SCENARIO_OK"]);
}

// US-047-AC4
fn us_047_ac4_the_fullscreen_audience_window_has_no_close_control_and_refuses_a_close(root: &Path) {
    check("fullscreen-close", root, &["SCENARIO_OK"]);
}

// US-047-AC6
fn us_047_ac6_after_a_forced_kill_while_live_the_next_start_is_idle_with_the_config_intact(root: &Path) {
    let before = std::fs::read(config_file(root)).expect("config saved by the earlier runs");
    let (_, lines) = run_child("live-then-killed", root);
    assert!(lines.iter().any(|l| l == "LIVE"), "the app went live before the kill: {lines:?}");
    assert_eq!(std::fs::read(config_file(root)).unwrap(), before, "the kill left config.json byte for byte as it was");
    // Presenting state is never written to disk.
    for f in files_under(root) {
        let text = String::from_utf8_lossy(&std::fs::read(&f).unwrap()).to_string();
        assert!(!text.contains("\"audience\":\"live\"") && !text.contains("\"audience\": \"live\""), "{f:?} holds presenting state");
    }
    check("after-kill", root, &["SCENARIO_OK"]);
    assert_eq!(std::fs::read(config_file(root)).unwrap(), before, "the next start left config.json as it was");
}

fn main() {
    if let Ok(scenario) = std::env::var("US047_SCENARIO") {
        match scenario.as_str() {
            "idle-close" => scenario_idle_close(),
            "live-close" => scenario_live_close(),
            "fullscreen-close" => scenario_fullscreen_close(),
            "live-then-killed" => scenario_live_then_killed(),
            "after-kill" => scenario_after_kill(),
            other => panic!("unknown scenario {other}"),
        }
        // Exit without tearing down GTK from a test binary.
        std::process::exit(0);
    }
    let root = std::env::temp_dir().join(format!("us-047-quit-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("data")).unwrap();
    std::fs::create_dir_all(root.join("config")).unwrap();
    us_047_ac1_closing_the_host_while_idle_quits_and_closes_the_audience_window(&root);
    println!("test us_047_ac1_closing_the_host_while_idle_quits_and_closes_the_audience_window ... ok");
    us_047_ac4_the_fullscreen_audience_window_has_no_close_control_and_refuses_a_close(&root);
    println!("test us_047_ac4_the_fullscreen_audience_window_has_no_close_control_and_refuses_a_close ... ok");
    us_047_ac2_closing_the_host_while_live_or_black_asks_and_cancel_keeps_everything(&root);
    println!("test us_047_ac2_closing_the_host_while_live_or_black_asks_and_cancel_keeps_everything ... ok");
    us_047_ac6_after_a_forced_kill_while_live_the_next_start_is_idle_with_the_config_intact(&root);
    println!("test us_047_ac6_after_a_forced_kill_while_live_the_next_start_is_idle_with_the_config_intact ... ok");
    let _ = std::fs::remove_dir_all(&root);
    println!("test result: ok. 4 passed; 0 failed");
    std::process::exit(0);
}
