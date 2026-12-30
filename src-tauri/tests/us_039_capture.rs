//! US-039 on the real runtime (Wry + WebKitGTK under Xvfb): the window capture and the screenshot
//! flow as the shipped host page runs them. Custom harness (`harness = false`, GTK main thread).
//! With no display this test FAILS; it never skips.
//!
//! The Sunnah view shows a local fixture page that is one solid colour (#7A1416), standing in for
//! sunnah.com. Checked here:
//! - US-039-AC1: `screenshot_capture` returns the host window's content WITH the Sunnah surface in
//!   it (the surface's colour where the surface is, the host page's colour on the rail), and the
//!   Sunnah view's "Send to screen" hides the surface before the overlay is drawn.
//! - US-039-AC3: the geometry header matches the window (scale, size).
//! - US-039-AC4: Copy puts the cut on the real clipboard as an image of the selection size times
//!   the scale, all the surface's colour, and the surface comes back; Present sends an `image`
//!   whose PNG is that cut, and the surface comes back.
//! - US-039-AC7: with the window capture made to fail (the `CaptureFault` test seam, managed only
//!   by this test; "permission denied" and another error), the
//!   Sunnah view's "Send to screen" shows the SHOT-CAPTURE sentence, draws no overlay, leaves the
//!   surface shown, publishes nothing and puts nothing on the clipboard.
//!
//! macOS and Windows (`xcap`, Screen Recording permission, DPI) are `[manual]` (US-039-AC8).

use presenter_core::windows::HOST_LABEL;
use revamp_presenter_lib::screenshot::CaptureFault;
use revamp_presenter_lib::sunnah::{shown, SunnahState};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Manager, Wry};

const DEADLINE: Duration = Duration::from_secs(30);

type Requests = Arc<Mutex<Vec<String>>>;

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

/// Answer one request from `root`; `extra` serves generated pages by path. Records the target.
fn serve_one(mut stream: TcpStream, root: &Path, extra: &[(&str, String)], seen: Option<&Requests>) {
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
    if let Some(seen) = seen {
        seen.lock().unwrap().push(target.clone());
    }
    let path = target.split(['?', '#']).next().unwrap_or("/").trim_start_matches('/').to_string();
    let path = if path.is_empty() { "index.html".to_string() } else { path };
    let body = extra
        .iter()
        .find(|(p, _)| *p == path)
        .map(|(_, b)| (b.clone().into_bytes(), "text/html; charset=utf-8"))
        .or_else(|| {
            let file = root.join(&path);
            let inside = file.canonicalize().map(|f| f.starts_with(root)).unwrap_or(false);
            if inside { std::fs::read(&file).ok().map(|b| (b, content_type(&file))) } else { None }
        });
    let response = match body {
        Some((body, kind)) => {
            let head = format!("HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            [head.into_bytes(), body].concat()
        }
        None => b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec(),
    };
    let _ = stream.write_all(&response);
}

fn serve(listener: TcpListener, root: PathBuf, extra: Vec<(&'static str, String)>, seen: Option<Requests>) {
    let extra = Arc::new(extra);
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let (root, extra, seen) = (root.clone(), extra.clone(), seen.clone());
            std::thread::spawn(move || serve_one(stream, &root, &extra, seen.as_ref()));
        }
    });
}

/// Serve the production bundle at the context's `devUrl`, where a debug build loads its pages.
fn serve_dist(context: &tauri::Context<Wry>) {
    let dev_url = context.config().build.dev_url.clone().expect("tauri.conf.json sets build.devUrl");
    let addr = format!("{}:{}", dev_url.host_str().expect("devUrl host"), dev_url.port_or_known_default().expect("devUrl port"));
    let root: PathBuf = Path::new(env!("CARGO_MANIFEST_DIR")).join("../dist").canonicalize().expect("dist/ exists: run `npm run build` first");
    assert!(root.join("index.html").is_file(), "dist/index.html exists: run `npm run build` first");
    let listener = TcpListener::bind(&addr).unwrap_or_else(|e| panic!("serve dist/ at {addr}: {e}"));
    serve(listener, root, Vec::new(), None);
}

fn pump(app: &mut App<Wry>, for_how_long: Duration) {
    let until = Instant::now() + for_how_long;
    while Instant::now() < until {
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        std::thread::sleep(Duration::from_millis(10));
    }
}

/// Run `js` (an expression) and wait for its JSON result.
fn eval_in(app: &mut App<Wry>, eval: impl FnOnce(String, Box<dyn Fn(String) + Send>) , js: &str) -> Option<String> {
    let slot: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let put = slot.clone();
    eval(js.to_string(), Box::new(move |r| *put.lock().unwrap() = Some(r)));
    let until = Instant::now() + Duration::from_secs(2);
    while Instant::now() < until {
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        if let Some(r) = slot.lock().unwrap().take() {
            return Some(r.trim_matches('"').to_string());
        }
        std::thread::sleep(Duration::from_millis(1));
    }
    None
}

fn eval_host(app: &mut App<Wry>, js: &str) -> Option<String> {
    // With the surface added, the host window holds two webviews: address the host page itself.
    let host = app.get_webview(HOST_LABEL).expect("host page");
    eval_in(app, move |js, cb| host.eval_with_callback(js, cb).expect("evaluate in the host page"), js)
}



/// Repeat until `check` gives Some.
fn wait<T>(app: &mut App<Wry>, what: &str, mut check: impl FnMut(&mut App<Wry>) -> Option<T>) -> T {
    let start = Instant::now();
    loop {
        if let Some(v) = check(app) {
            return v;
        }
        assert!(start.elapsed() < DEADLINE, "{what}: not seen within {DEADLINE:?}");
        pump(app, Duration::from_millis(50));
    }
}

fn wait_host(app: &mut App<Wry>, js: &str, what: &str) -> String {
    wait(app, what, |app| eval_host(app, js).filter(|v| !v.is_empty() && v != "null"))
}





/// The capture, read through the host page: header and the RGB at two points (CSS px).
const CAPTURE_JS: &str = r##"(() => {
  if (window.__us039 === undefined) {
    window.__us039 = "";
    (async () => {
      const raw = new Uint8Array(await window.__TAURI_INTERNALS__.invoke("screenshot_capture"));
      const cut = raw.indexOf(10);
      const header = JSON.parse(new TextDecoder().decode(raw.subarray(0, cut)));
      const bitmap = await createImageBitmap(new Blob([raw.subarray(cut + 1)], { type: "image/png" }));
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      const offX = header.inner.x - header.outer.x, offY = header.inner.y - header.outer.y;
      const at = (x, y) => Array.from(ctx.getImageData(Math.round(offX + x * header.scale), Math.round(offY + y * header.scale), 1, 1).data.slice(0, 3)).join(" ");
      const area = document.querySelector("[data-sunnah-area]").getBoundingClientRect();
      const rail = document.querySelector("[data-rail='quran']").getBoundingClientRect();
      window.__us039 = JSON.stringify({
        header,
        bitmap: [bitmap.width, bitmap.height],
        view: [innerWidth, innerHeight, devicePixelRatio],
        surface: at(area.x + area.width / 2, area.y + area.height / 2),
        rail: at(rail.x + 2, rail.y + 2),
      });
    })().catch((e) => (window.__us039 = "ERROR " + e));
    return "";
  }
  return window.__us039;
})()"##;

/// Drag over the middle of the Sunnah area on the overlay with real DOM mouse events.
const DRAG_JS: &str = r##"(() => {
  const o = document.querySelector("[data-shot-overlay]");
  if (!o) return "";
  const a = document.querySelector("[data-sunnah-area]").getBoundingClientRect();
  const x0 = Math.round(a.x + a.width / 2 - 60), y0 = Math.round(a.y + a.height / 2 - 30);
  const ev = (t, x, y, target) => target.dispatchEvent(new MouseEvent(t, { clientX: x, clientY: y, button: 0, bubbles: true }));
  ev("mousedown", x0, y0, o);
  ev("mousemove", x0 + 60, y0 + 15, window);
  ev("mousemove", x0 + 120, y0 + 40, window);
  ev("mouseup", x0 + 120, y0 + 40, window);
  return "dragged";
})()"##;

fn surface_shown(app: &App<Wry>) -> bool {
    shown(&app.state::<SunnahState>()).is_some()
}

fn start_shot(app: &mut App<Wry>) {
    eval_host(app, r#"(document.querySelector('[data-view="sunnah"] [data-send-to-screen] button').click(), "clicked")"#);
    // The surface is hidden first; the overlay comes after (US-039-AC1).
    wait_host(app, r#"document.querySelector("[data-shot-overlay]") ? "overlay" : """#, "the overlay");
    assert!(!surface_shown(app), "US-039-AC1: the Sunnah surface is hidden while the overlay is up");
    assert_eq!(wait_host(app, DRAG_JS, "the drag"), "dragged");
    wait_host(app, r#"document.querySelector("[data-shot-actions]") ? "actions" : """#, "Present, Copy, Cancel");
}

fn pick(app: &mut App<Wry>, action: &str) {
    eval_host(app, &format!(r#"(document.querySelector('[data-shot-action="{action}"]').click(), "clicked")"#));
    wait_host(app, r#"document.querySelector("[data-shot-overlay]") ? "" : "gone""#, "the overlay closed");
    wait(app, "the surface shown again", |app| surface_shown(app).then_some(()));
    // The flow ends in the page once the surface has answered.
    pump(app, Duration::from_millis(500));
}

fn is_red(rgb: &str) -> bool {
    let v: Vec<i64> = rgb.split(' ').map(|n| n.parse().unwrap()).collect();
    (v[0] - 122).abs() <= 2 && (v[1] - 20).abs() <= 2 && (v[2] - 22).abs() <= 2
}

// US-039-AC1, US-039-AC3
fn us_039_ac1_the_capture_holds_the_host_page_and_the_sunnah_surface(app: &mut App<Wry>) -> f64 {
    let raw = wait_host(app, CAPTURE_JS, "the capture");
    assert!(!raw.starts_with("ERROR"), "the capture: {raw}");
    let v: serde_json::Value = serde_json::from_str(&raw.replace("\\\"", "\"")).unwrap_or_else(|e| panic!("{e}: {raw}"));
    println!("capture: {v}");
    let scale = v["header"]["scale"].as_f64().unwrap();
    let view = &v["view"];
    assert_eq!(v["bitmap"][0], v["header"]["image"]["width"], "US-039-AC3: the header says the image's size");
    assert_eq!(
        v["header"]["inner"]["width"].as_f64().unwrap(),
        (view[0].as_f64().unwrap() * scale).round(),
        "US-039-AC3: the page's width in the capture is its CSS width times the scale"
    );
    assert!(is_red(v["surface"].as_str().unwrap()), "US-039-AC1: the Sunnah surface is in the capture: {}", v["surface"]);
    assert!(!is_red(v["rail"].as_str().unwrap()), "US-039-AC1: the host page is in the capture: {}", v["rail"]);
    scale
}

// US-039-AC7
fn us_039_ac7_a_failed_capture_shows_shot_capture_and_sends_nothing(app: &mut App<Wry>) {
    const SENTENCE: &str = "Could not capture the window. On Mac, allow Screen Recording for Revamp Presenter in System Settings. Code SHOT-CAPTURE.";
    const STATE_JS: &str = r##"(() => {
      if (window.__us039s === undefined) {
        window.__us039s = "";
        window.__TAURI_INTERNALS__.invoke("presenting_get").then((s) => (window.__us039s = "S" + JSON.stringify(s)), (e) => (window.__us039s = "ERROR " + e));
        return "";
      }
      const v = window.__us039s;
      if (v) window.__us039s = undefined;
      return v;
    })()"##;
    let before = wait_host(app, STATE_JS, "presenting state before");
    assert!(before.starts_with('S'), "{before}");
    let mut clipboard = arboard::Clipboard::new().expect("a clipboard");
    clipboard.set_text("us-039-ac7 marker").expect("put text on the clipboard");
    let starts = [
        ("xcap: permission denied", r#"(document.querySelector('[data-view="sunnah"] [data-send-to-screen] button').click(), "clicked")"#),
        ("the app's window was not found", r#"(document.querySelector('[data-view="sunnah"] [data-send-to-screen] button').click(), "clicked")"#),
    ];
    for (error, start) in starts {
        *app.state::<CaptureFault>().0.lock().unwrap() = Some(error.to_string());
        assert_eq!(eval_host(app, start).as_deref(), Some("clicked"));
        let shown_text = wait_host(app, r#"document.querySelector("[data-shot-message]")?.textContent ?? """#, "the SHOT-CAPTURE message");
        assert_eq!(shown_text, SENTENCE, "US-039-AC7: the host sees the sentence ({error})");
        pump(app, Duration::from_millis(300));
        let overlay = eval_host(app, r#"document.querySelector("[data-shot-overlay]") ? "overlay" : "none""#);
        assert_eq!(overlay.as_deref(), Some("none"), "US-039-AC7: no overlay is drawn ({error})");
        assert!(surface_shown(app), "US-039-AC7: the Sunnah surface stays shown ({error})");
        let after = wait_host(app, STATE_JS, "presenting state after");
        assert_eq!(after, before, "US-039-AC7: nothing is sent ({error})");
        assert_eq!(clipboard.get_text().ok().as_deref(), Some("us-039-ac7 marker"), "US-039-AC7: nothing is copied ({error})");
        // Close the message for the next start.
        eval_host(app, r#"(document.querySelector(".shot-message__close").click(), "closed")"#);
        wait_host(app, r#"document.querySelector("[data-shot-message]") ? "" : "gone""#, "the message closed");
    }
    *app.state::<CaptureFault>().0.lock().unwrap() = None;
}

// US-039-AC4 (Copy)
fn us_039_ac4_copy_puts_the_cut_on_the_clipboard_and_restores_the_surface(app: &mut App<Wry>, scale: f64) {
    start_shot(app);
    pick(app, "copy");
    let mut clipboard = arboard::Clipboard::new().expect("a clipboard");
    let image = wait(app, "the image on the clipboard", |_| clipboard.get_image().ok());
    println!("clipboard image {}x{}", image.width, image.height);
    assert_eq!((image.width, image.height), ((120.0 * scale).round() as usize, (40.0 * scale).round() as usize), "US-039-AC4: the selection size times the scale");
    assert!(image.bytes.chunks(4).all(|p| (p[0] as i64 - 122).abs() <= 2 && (p[1] as i64 - 20).abs() <= 2), "US-039-AC4: the cut is the Sunnah surface's area");
}

// US-039-AC4 (Present)
fn us_039_ac4_present_sends_the_cut_as_an_image_and_restores_the_surface(app: &mut App<Wry>, scale: f64) {
    start_shot(app);
    pick(app, "present");
    // Until NOTES.md "S8 blocker" is fixed, `presenting_publish` (it extracts `WebviewWindow`) is
    // refused while the Sunnah surface is in the host window, so the state below never arrives.
    let refused = eval_host(app, r#"document.querySelector("[data-shot-message]")?.textContent ?? "none""#).unwrap_or_default();
    assert_eq!(refused, "none", "US-039-AC4: Present sent the crop without a message");
    let js = r##"(() => {
      if (window.__us039p === undefined) {
        window.__us039p = "";
        window.__TAURI_INTERNALS__.invoke("presenting_get").then(async (s) => {
          if (!s || !s.live || s.live.kind !== "image") { window.__us039p = "none " + JSON.stringify(s && s.live && s.live.kind); return; }
          // An <img> reads the data URL (the page's CSP allows data: images, not data: fetches).
          const bitmap = new Image();
          bitmap.src = s.live.payload.png;
          await bitmap.decode();
          const c = document.createElement("canvas");
          c.width = bitmap.width; c.height = bitmap.height;
          const ctx = c.getContext("2d"); ctx.drawImage(bitmap, 0, 0);
          window.__us039p = [bitmap.width, bitmap.height, Array.from(ctx.getImageData(5, 5, 1, 1).data.slice(0, 3)).join(" ")].join(",");
        }, (e) => (window.__us039p = "ERROR " + e));
        return "";
      }
      if (window.__us039p.startsWith("none")) { const v = window.__us039p; window.__us039p = undefined; return ""; }
      return window.__us039p;
    })()"##;
    let sent = wait_host(app, js, "the image in presenting state");
    println!("presenting: {sent}");
    assert!(!sent.starts_with("ERROR"), "{sent}");
    let parts: Vec<&str> = sent.split(',').collect();
    assert_eq!((parts[0].parse::<f64>().unwrap(), parts[1].parse::<f64>().unwrap()), ((120.0 * scale).round(), (40.0 * scale).round()), "US-039-AC4: Present sends the crop");
    assert!(is_red(parts[2]), "US-039-AC4: the crop is the selected area: {}", parts[2]);
}

fn main() {
    let root = std::env::temp_dir().join(format!("us-039-capture-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let fixtures: PathBuf = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/sunnah").canonicalize().expect("tests/fixtures/sunnah");
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind the fixture server");
    let site = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
    serve(listener, fixtures, Vec::new(), None);
    let config_dir = root.join("config").join("sg.revamp.presenter");
    std::fs::create_dir_all(&config_dir).unwrap();
    std::fs::create_dir_all(root.join("data")).unwrap();
    let config = serde_json::json!({ "configVersion": 2, "sunnah": { "url": format!("{site}/capture.html"), "hideSelectors": [], "allowedHosts": ["127.0.0.1"] } });
    std::fs::write(config_dir.join("config.json"), config.to_string()).unwrap();
    // Set before any thread starts (custom harness, main thread).
    std::env::set_var("XDG_DATA_HOME", root.join("data"));
    std::env::set_var("XDG_CONFIG_HOME", root.join("config"));

    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default().manage(CaptureFault::default())).build(context).expect("app builds on the real runtime");
    pump(&mut app, Duration::from_millis(200));
    wait_host(&mut app, r#"document.querySelector('[data-rail="sunnah"]') ? "up" : """#, "the host page");
    eval_host(&mut app, r#"(document.querySelector('[data-rail="sunnah"]').click(), "clicked")"#);
    wait_host(&mut app, r#"document.querySelector('[data-sunnah-state="ready"]') ? "ready" : """#, "the Sunnah view ready");
    wait(&mut app, "the surface shown", |app| surface_shown(app).then_some(()));
    pump(&mut app, Duration::from_millis(500));

    let scale = us_039_ac1_the_capture_holds_the_host_page_and_the_sunnah_surface(&mut app);
    println!("test us_039_ac1_the_capture_holds_the_host_page_and_the_sunnah_surface ... ok");
    us_039_ac7_a_failed_capture_shows_shot_capture_and_sends_nothing(&mut app);
    println!("test us_039_ac7_a_failed_capture_shows_shot_capture_and_sends_nothing ... ok");
    us_039_ac4_copy_puts_the_cut_on_the_clipboard_and_restores_the_surface(&mut app, scale);
    println!("test us_039_ac4_copy_puts_the_cut_on_the_clipboard_and_restores_the_surface ... ok");
    us_039_ac4_present_sends_the_cut_as_an_image_and_restores_the_surface(&mut app, scale);
    println!("test us_039_ac4_present_sends_the_cut_as_an_image_and_restores_the_surface ... ok");
    let _ = std::fs::remove_dir_all(&root);
    println!("test result: ok. 4 passed; 0 failed");
    std::process::exit(0);
}
