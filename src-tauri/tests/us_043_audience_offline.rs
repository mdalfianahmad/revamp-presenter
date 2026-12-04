//! US-043-AC5 on the AUDIENCE WINDOW, on the real runtime (Wry + WebKitGTK), session 11: with the
//! network unavailable and a prepared cache, slides sent from the real host page show in the real
//! audience webview, each from its own cached picture. Needs a display: CI runs it under
//! `xvfb-run`. Custom harness (`harness = false`) because GTK must run on the main thread. With
//! no display this test FAILS; it never skips.
//!
//! Whole shipped path: the app is built by `build_app` with the real context; both windows load the
//! production web bundle (`dist/`, served at the `devUrl` a debug build loads, as in
//! `us_040_idle_screen.rs`). App config and data go to a temporary `XDG_CONFIG_HOME` /
//! `XDG_DATA_HOME`, so the person's own files are not touched.
//!
//! "Prepared cache": the test writes the cache files the way `cache_page_put` and
//! `cache_image_fetch` do (`core::cache`, in `<app data>/offline-cache`): the page record for the
//! seeded READ item "Azan and doa after Azan" with 9 slide images, and the 9 images, each a
//! different colour. The image addresses are on the slide host but name no real file, so no
//! network could ever answer them with these pictures.
//!
//! "Network unavailable": every proxy variable points at a closed local port before the app
//! starts, so the app's native fetches (`ureq` honours them) fail; the host page proves it by
//! showing "Saved copy from" (its background refresh failed, US-043-AC3).
//!
//! The test drives the host page as a person would (open the item, Send to screen, the control
//! bar's Next) and reads the audience page's DOM: the slide image must have decoded and its
//! pixel must be that slide's colour. It also measures, over the real IPC path
//! (`presenting_publish`, the `presenting://state` event), the size of the published state and
//! the time from the host's press to the audience page showing the slide (an upper bound: it
//! includes the test's own script round trips), against the PRD 7.3 target of 500 ms.

use presenter_core::cache::{page_record, Cache};
use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Manager, WebviewWindow, Wry};

const DEADLINE: Duration = Duration::from_secs(30);
/// PRD 7.3: "Send to screen" to visible on the audience display within 500 ms for cached content.
const LIMIT: Duration = Duration::from_millis(500);
/// The seeded READ item opened (render `slides`).
const ITEM: &str = "read-02";
const SLIDES: usize = 9;
/// Image size: a solid colour with a band of noise at the bottom, so each file is about the size
/// of a real slide (the fixture page's slides are 9 to 56 KB).
const W: u32 = 480;
const H: u32 = 270;
const NOISE_ROWS: u32 = 45;

fn colour(i: usize) -> [u8; 3] {
    [20 + 25 * i as u8, 90, 200 - 20 * i as u8]
}

fn slide_url(i: usize) -> String {
    format!("https://images.squarespace-cdn.com/s11-offline-check/no-such-file/slide-{}.png", i + 1)
}

fn slide_png(i: usize) -> Vec<u8> {
    let mut pixels = Vec::with_capacity((W * H * 3) as usize);
    let mut seed: u32 = 0x9e37_79b9 ^ i as u32;
    for y in 0..H {
        for _ in 0..W {
            if y >= H - NOISE_ROWS {
                for _ in 0..3 {
                    seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    pixels.push((seed >> 24) as u8);
                }
            } else {
                pixels.extend_from_slice(&colour(i));
            }
        }
    }
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, W, H);
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().expect("png header");
        writer.write_image_data(&pixels).expect("png data");
    }
    out
}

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

/// The host page: from wherever it is, open REVAMP, READ, then the item; once its view is up,
/// its URL.
fn host_open_item() -> String {
    format!(
        r#"(() => {{
  const view = document.querySelector(".page-view[data-node-url]");
  if (view) return view.getAttribute("data-node-url");
  const row = document.querySelector('[data-node-id="{ITEM}"]');
  if (row) {{ row.click(); return ""; }}
  const read = document.querySelector('[data-node-id="read"]');
  if (read) {{ read.click(); return ""; }}
  const revamp = document.querySelector('[data-node-id="revamp"]');
  if (revamp) {{ revamp.click(); return ""; }}
  const home = document.querySelector('[data-rail="home"]');
  if (home) home.click();
  return "";
}})()"#
    )
}

const HOST_GO_HOME: &str = r#"(() => { const h = document.querySelector('[data-rail="home"]'); if (!h) return ""; h.click(); return document.querySelector(".page-view") ? "" : "home"; })()"#;

/// The host page shows the cached copy: the counter, a stage image from the cache (blob) and the
/// "Saved copy from" line (the background refresh failed: no network).
const HOST_CACHED_VIEW: &str = r#"(() => {
  const counter = document.querySelector("[data-slide-counter]");
  const img = document.querySelector("[data-slide-stage] img");
  const saved = document.querySelector("[data-saved-copy]");
  if (!counter || !img || !saved || !(img.getAttribute("src") || "").startsWith("blob:") || !img.complete || !img.naturalWidth) return "";
  return counter.textContent + " | " + saved.textContent;
})()"#;

const HOST_SEND: &str = r#"(() => {
  const send = document.querySelector("[data-send-to-screen] button");
  if (!send || send.disabled) return "";
  send.click();
  return "sent";
})()"#;

const HOST_NEXT: &str = r#"(() => {
  const next = Array.from(document.querySelectorAll("[data-control-bar] button")).find((b) => b.getAttribute("aria-label") === "Next");
  if (!next || next.disabled) return "";
  next.click();
  return "pressed";
})()"#;

/// The audience page: the colour of the live slide image once it has decoded ("r,g,b"), else "".
const AUDIENCE_SLIDE: &str = r#"(() => {
  const img = document.querySelector('[data-audience-screen="live"][data-audience-kind="slides"] img');
  if (!img || !img.complete || !img.naturalWidth) return "";
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const p = ctx.getImageData(Math.floor(img.naturalWidth / 2), Math.floor(img.naturalHeight / 3), 1, 1).data;
  return [p[0], p[1], p[2]].join(",") + "|" + (img.getAttribute("src") || "").slice(0, 22);
})()"#;

/// Ask for the published presenting state (as the audience page does) and keep its size.
const ASK_PUBLISHED: &str = r#"(() => {
  window.__us043Published = "";
  window.__TAURI_INTERNALS__.invoke("presenting_get").then((s) => { window.__us043Published = JSON.stringify(s); });
  return "asked";
})()"#;
const READ_PUBLISHED: &str = r#"(() => {
  const raw = window.__us043Published;
  if (!raw) return "";
  const s = JSON.parse(raw);
  const p = s && s.live && s.live.payload;
  return [raw.length, p ? p.index : -1, p && p.sources ? p.sources.filter((x) => x.startsWith("data:image/")).length : 0].join(",");
})()"#;

/// Poll the audience page until it shows slide `i` (its colour from a decoded image); the time it took.
fn audience_shows(app: &mut App<Wry>, i: usize, since: Instant) -> Duration {
    let want = colour(i).map(|c| c.to_string()).join(",");
    let mut last = String::new();
    while since.elapsed() < Duration::from_secs(10) {
        let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
        if let Some(seen) = eval(app, &audience, AUDIENCE_SLIDE) {
            let seen = seen.trim_matches('"').to_string();
            if seen.split('|').next() == Some(want.as_str()) {
                assert!(seen.ends_with("|data:image/png;base64,"), "slide {}: drawn from the data the host sent, got {seen}", i + 1);
                return since.elapsed();
            }
            last = seen;
        }
    }
    panic!("slide {}: the audience page did not show colour {want} within 10 s (last seen {last:?})", i + 1)
}

// US-043-AC5
fn us_043_ac5_audience_window_shows_cached_slides_with_the_network_unavailable() {
    let root = std::env::temp_dir().join(format!("us-043-audience-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("data")).unwrap();
    std::fs::create_dir_all(root.join("config")).unwrap();
    // Set before any thread starts (custom harness, main thread). A closed port: nothing answers.
    let dead = TcpListener::bind("127.0.0.1:0").unwrap();
    let dead_proxy = format!("http://{}", dead.local_addr().unwrap());
    drop(dead);
    std::env::set_var("XDG_DATA_HOME", root.join("data"));
    std::env::set_var("XDG_CONFIG_HOME", root.join("config"));
    for name in ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"] {
        std::env::set_var(name, &dead_proxy);
    }
    for name in ["NO_PROXY", "no_proxy"] {
        std::env::set_var(name, "localhost,127.0.0.1");
    }
    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default())
        .build(context)
        .expect("app builds on the real runtime");
    pump(&mut app, Duration::from_millis(200));
    wait_for(&mut app, HOST_LABEL, r#"document.querySelector('[data-rail="home"]') ? "up" : """#, "the host page");
    // Let the display runtime place the audience window.
    pump(&mut app, Duration::from_millis(1500));

    // Open the item once to learn its address (no copy yet, no network: it shows an error).
    let url = wait_for(&mut app, HOST_LABEL, &host_open_item(), "the item's page view");
    println!("item address: {url}");

    // Prepare the cache as Prepare for offline leaves it.
    let cache = Cache::new(app.path().app_data_dir().expect("app data dir").join("offline-cache"));
    let images: Vec<String> = (0..SLIDES).map(slide_url).collect();
    let body = serde_json::json!({ "found": "slides", "page": { "title": "Azan and doa after Azan", "html": "", "images": images } });
    cache
        .put_page(&url, &page_record(&url, "2026-12-01T08:30:00.000Z", &body.to_string()).unwrap())
        .expect("write the page record");
    let mut bytes = 0;
    for (i, u) in images.iter().enumerate() {
        let png = slide_png(i);
        bytes += png.len();
        cache.put_image(u, "image/png", &png).expect("write a cached image");
    }
    println!("cache: 1 page, {SLIDES} images, {bytes} bytes of images");

    // Open the item again: the cached copy, the cached images, and the failed refresh.
    wait_for(&mut app, HOST_LABEL, HOST_GO_HOME, "back to Home");
    let shown = wait_for(&mut app, HOST_LABEL, &host_open_item(), "the item's page view again");
    assert_eq!(shown, url);
    let view = wait_for(&mut app, HOST_LABEL, HOST_CACHED_VIEW, "the cached copy with its images in the host page");
    println!("host page: {view}");
    assert!(view.starts_with("1 / 9 | Saved copy from"), "the host shows the cached copy and its refresh failed (no network): {view}");

    let mut times = Vec::new();
    let pressed = Instant::now();
    wait_for(&mut app, HOST_LABEL, HOST_SEND, "Send to screen");
    times.push(audience_shows(&mut app, 0, pressed));
    for i in 1..SLIDES {
        let pressed = Instant::now();
        wait_for(&mut app, HOST_LABEL, HOST_NEXT, "the control bar's Next");
        times.push(audience_shows(&mut app, i, pressed));
    }
    wait_for(&mut app, AUDIENCE_LABEL, ASK_PUBLISHED, "ask for the published state");
    let published = wait_for(&mut app, AUDIENCE_LABEL, READ_PUBLISHED, "the published state");
    let parts: Vec<usize> = published.split(',').map(|p| p.parse().unwrap()).collect();
    println!(
        "published state: {} bytes of JSON per update, index {}, {} cached slides as data URLs",
        parts[0], parts[1], parts[2]
    );
    assert_eq!((parts[1], parts[2]), (SLIDES - 1, SLIDES), "the state carries all {SLIDES} cached slides");
    for (i, t) in times.iter().enumerate() {
        println!("slide {}: on the audience page {} ms after the press", i + 1, t.as_millis());
    }
    let worst = *times.iter().max().unwrap();
    assert!(worst <= LIMIT, "slowest press-to-audience time {} ms is over {} ms", worst.as_millis(), LIMIT.as_millis());
    let _ = std::fs::remove_dir_all(&root);
}

fn main() {
    us_043_ac5_audience_window_shows_cached_slides_with_the_network_unavailable();
    println!("test us_043_ac5_audience_window_shows_cached_slides_with_the_network_unavailable ... ok");
    println!("test result: ok. 1 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
