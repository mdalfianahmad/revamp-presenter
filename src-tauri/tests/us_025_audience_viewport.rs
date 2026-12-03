//! US-025-AC3 (and the host half of US-025-AC1/AC4) on the real runtime (Wry + WebKitGTK): the
//! host paginates the live Quran content at the real audience window's size, which reaches the
//! host page through Tauri. Needs a display: CI runs it under `xvfb-run`. Custom harness
//! (`harness = false`) because GTK must run on the main thread. With no display this test
//! FAILS; it never skips.
//!
//! The path under test is the one the Quran paginator uses: `QuranRuntime` (host page) asks the
//! bridge `audienceViewport()` (`src/platform/tauri.ts`: `Window.getByLabel("audience")`,
//! `innerSize()`, `scaleFactor()` over IPC, permissions from `core:default` in
//! `capabilities/host.json`), paginates at that size, and keeps the live `page` on the real
//! pages: a step past the last page is moved back to the host's last page. The audience page
//! paginates at its own `window.innerWidth` x `innerHeight`. So after many Next presses the
//! published `page` equals the audience's page count minus one exactly when the host
//! paginated at the audience window's size; had the host used any other size (for example the
//! 1280x720 reference it falls back to when the size does not arrive), its last page would be
//! another index.
//!
//! What the test does: starts the app with the production bundle in both real windows (as
//! `us_040_idle_screen.rs` does), sets the audience window to a known size from Rust, checks the
//! audience page sees that size, then in the real host page opens the Quran view, sends Al-Mulk
//! (67) and presses the control bar's Next many times. It reads the published presenting state
//! (`presenting_get`, as the audience page does) and the audience page's own page count. It
//! does this at the 1280x720 reference size and at two other sizes whose page counts differ
//! from it and from each other, so a host paging at any one fixed size cannot pass.
//!
//! A debug test build does not embed `dist/`: Tauri loads the configured `devUrl` instead. So
//! this test serves `dist/` at that URL itself. App config and data go to a temporary
//! `XDG_CONFIG_HOME` / `XDG_DATA_HOME`, so the person's own files are not touched.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, LogicalSize, Manager, WebviewWindow, Wry};

const DEADLINE: Duration = Duration::from_secs(30);
/// The size the host falls back to when the audience size does not arrive (`AUDIENCE_REFERENCE`
/// in `src/presenting/limits.ts`), measured first so the sizes below can be shown to differ from it.
const REFERENCE: (f64, f64) = (1280.0, 720.0);
/// Two audience sizes (logical pixels) whose page counts for Al-Mulk with translation differ
/// from each other and from the reference size's.
const SIZES: [(f64, f64); 2] = [(800.0, 600.0), (1920.0, 800.0)];
/// More Next presses than either size has pages.
const PRESSES: usize = 60;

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

/// Evaluate `js` in the window given by `label` until it returns a non-empty string.
fn wait_for(app: &mut App<Wry>, label: &str, js: &str, what: &str) -> String {
    let start = Instant::now();
    loop {
        assert!(start.elapsed() < DEADLINE, "{what}: not seen within {DEADLINE:?}");
        let window = app.get_webview_window(label).unwrap_or_else(|| panic!("{label} window"));
        if let Some(v) = eval(app, &window, js) {
            let v = v.trim_matches('"').to_string();
            if !v.is_empty() && v != "null" {
                return v;
            }
        }
        pump(app, Duration::from_millis(50));
    }
}

/// The host page: open the Quran view from the rail; once Al-Mulk's chip is there, load it and
/// press Send to screen. Returns "sent" once Send was pressed.
const HOST_SEND_MULK: &str = r#"(() => {
  const chip = Array.from(document.querySelectorAll("[data-quran-chips] button")).find((b) => / 67$/.test(b.textContent || ""));
  if (!chip) {
    const rail = document.querySelector('[data-rail="quran"]');
    if (rail) rail.click();
    return "";
  }
  if (chip.getAttribute("aria-pressed") !== "true") { chip.click(); return ""; }
  const send = document.querySelector("[data-send-to-screen] button");
  if (!send) return "";
  send.click();
  return "sent";
})()"#;

/// The host page: press the control bar's Next `PRESSES` times.
fn host_press_next() -> String {
    format!(
        r#"(() => {{
  const next = document.querySelector('[data-control-bar] button[aria-label="Next"]');
  if (!next || next.disabled) return "";
  for (let i = 0; i < {PRESSES}; i++) next.click();
  return "pressed";
}})()"#
    )
}

/// The audience page's own size and, once its Quran pages are ready, their count and the page shown.
const AUDIENCE_PAGES: &str = r#"(() => {
  const s = document.querySelector("[data-quran-screen]");
  if (!s || s.getAttribute("data-quran-state") !== "ready") return "";
  return [window.innerWidth, window.innerHeight, s.getAttribute("data-page-count"), s.getAttribute("data-current-page")].join(",");
})()"#;

/// The audience page's own size.
const AUDIENCE_SIZE: &str = r#"[window.innerWidth, window.innerHeight].join(",")"#;

/// Ask for the published presenting state (as the audience page does) and keep it for `READ_PAGE`.
const ASK_PUBLISHED: &str = r#"(() => {
  window.__us025Published = "";
  window.__TAURI_INTERNALS__.invoke("presenting_get").then((s) => { window.__us025Published = JSON.stringify(s); });
  return "asked";
})()"#;
/// The published live Quran page index, once `ASK_PUBLISHED` has its answer.
const READ_PAGE: &str = r#"(() => {
  const raw = window.__us025Published;
  if (!raw) return "";
  const s = JSON.parse(raw);
  return s && s.live && s.live.kind === "quran" ? String(s.live.payload.page) : "not-quran";
})()"#;

fn published_page(app: &mut App<Wry>) -> usize {
    wait_for(app, AUDIENCE_LABEL, ASK_PUBLISHED, "ask for the published state");
    let v = wait_for(app, AUDIENCE_LABEL, READ_PAGE, "the published state");
    v.parse().unwrap_or_else(|_| panic!("the live content is the sent surah, got {v}"))
}

fn set_audience_size(app: &mut App<Wry>, (w, h): (f64, f64)) {
    let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
    audience.set_size(LogicalSize::new(w, h)).expect("set the audience window size");
    let want = format!("{},{}", w as u32, h as u32);
    let start = Instant::now();
    loop {
        pump(app, Duration::from_millis(100));
        let window = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
        if eval(app, &window, AUDIENCE_SIZE).is_some_and(|v| v.trim_matches('"') == want) {
            return;
        }
        assert!(start.elapsed() < DEADLINE, "the audience page did not reach {want}");
    }
}

/// After many Next presses at the audience's current size, settle and return
/// (audience page count, page the audience shows, page the host published).
fn last_page_at(app: &mut App<Wry>, (w, h): (f64, f64)) -> (usize, usize, usize) {
    wait_for(app, HOST_LABEL, &host_press_next(), "the control bar's Next");
    // Let the host runtime correct the page and the audience repaginate.
    let mut last: Option<(String, usize)> = None;
    let start = Instant::now();
    loop {
        pump(app, Duration::from_millis(300));
        let seen = wait_for(app, AUDIENCE_LABEL, AUDIENCE_PAGES, "the audience's Quran pages");
        let page = published_page(app);
        if last.as_ref().is_some_and(|(s, p)| *s == seen && *p == page) {
            let parts: Vec<&str> = seen.split(',').collect();
            assert_eq!(
                (parts[0], parts[1]),
                (format!("{}", w as u32).as_str(), format!("{}", h as u32).as_str()),
                "the audience page paginates at the size set"
            );
            return (parts[2].parse().unwrap(), parts[3].parse().unwrap(), page);
        }
        last = Some((seen, page));
        assert!(start.elapsed() < DEADLINE, "the published page did not settle");
    }
}

// US-025-AC3
fn us_025_ac3_the_host_pages_at_the_real_audience_window_size_reached_through_tauri() {
    let root = std::env::temp_dir().join(format!("us-025-viewport-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("data")).unwrap();
    std::fs::create_dir_all(root.join("config")).unwrap();
    // Set before any thread starts (custom harness, main thread).
    std::env::set_var("XDG_DATA_HOME", root.join("data"));
    std::env::set_var("XDG_CONFIG_HOME", root.join("config"));

    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default())
        .build(context)
        .expect("app builds on the real runtime");
    pump(&mut app, Duration::from_millis(200));
    // The host page is up and the display runtime has placed the audience window.
    wait_for(&mut app, HOST_LABEL, r#"document.querySelector('[data-rail="quran"]') ? "up" : """#, "the host page");
    pump(&mut app, Duration::from_millis(1500));

    set_audience_size(&mut app, SIZES[0]);
    wait_for(&mut app, HOST_LABEL, HOST_SEND_MULK, "Send of Al-Mulk from the Quran view");

    let mut counts = Vec::new();
    for size in [REFERENCE].into_iter().chain(SIZES) {
        set_audience_size(&mut app, size);
        let (count, shown, published) = last_page_at(&mut app, size);
        println!("audience {}x{}: {count} pages; the host moved page to {published}; the audience shows {shown}", size.0, size.1);
        assert!(count > 1, "Al-Mulk takes more than one page at {size:?}");
        assert_eq!(
            published,
            count - 1,
            "at {size:?} the host's last page is the audience's last page: the host paginated at the audience window's size"
        );
        assert_eq!(shown, count - 1, "the audience shows its last page");
        counts.push(count);
    }
    let reference = counts[0];
    assert!(
        counts[1] != reference && counts[2] != reference && counts[1] != counts[2],
        "the page counts {counts:?} (reference first) all differ, so a host paging at the reference size, or at any one fixed size, fails"
    );
    let _ = std::fs::remove_dir_all(&root);
}

fn main() {
    us_025_ac3_the_host_pages_at_the_real_audience_window_size_reached_through_tauri();
    println!("test us_025_ac3_the_host_pages_at_the_real_audience_window_size_reached_through_tauri ... ok");
    println!("test result: ok. 1 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
