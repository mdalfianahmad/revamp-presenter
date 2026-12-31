//! Session 17, Alfian's request of 4 December 2026 (no PRD criterion), changed by session 19
//! (Alfian's request of 5 December 2026): on the real runtime (Wry + WebKitGTK), as the shipped
//! host page runs it.
//!
//! Session 17 made the Resources rail entry open the revamp.sg resources page in the Sunnah view's
//! embedded surface; session 19 replaced that with a native list of resource pages, so the checks of
//! the embedded Resources surface were removed (ruling F, named in the PR; the shared surface stays
//! covered for Sunnah by `us_037_sunnah_surface.rs`). Checked now: the Resources rail entry shows the
//! native list and adds no child webview; and the Qasidah view's bundled PDF through the real
//! `bundled_pdf_read` command (host page gets the exact bytes, the audience page is refused).
//!
//! Needs a display: CI runs it under `xvfb-run`. Custom harness (`harness = false`) because GTK must
//! run on the main thread. With no display this test FAILS; it never skips. A debug test build loads
//! the configured `devUrl`, so this test serves `dist/` there itself. App config and data go to a
//! temporary `XDG_CONFIG_HOME` / `XDG_DATA_HOME` (no config file: the app starts from the seed).

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::sunnah::SUNNAH_LABEL;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Manager, Wry};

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

fn serve(listener: TcpListener, root: PathBuf) {
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let root = root.clone();
            std::thread::spawn(move || serve_one(stream, &root));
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
    serve(listener, root);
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

fn host_webview_count(app: &App<Wry>) -> usize {
    app.get_window(HOST_LABEL).expect("host window").webviews().len()
}

struct Ctx {
    root: PathBuf,
}

fn setup() -> (App<Wry>, Ctx) {
    let root = std::env::temp_dir().join(format!("s17-resources-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("config")).unwrap();
    std::fs::create_dir_all(root.join("data")).unwrap();
    // Set before any thread starts (custom harness, main thread).
    std::env::set_var("XDG_DATA_HOME", root.join("data"));
    std::env::set_var("XDG_CONFIG_HOME", root.join("config"));

    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default()).build(context).expect("app builds on the real runtime");
    pump(&mut app, Duration::from_millis(200));
    wait_host(&mut app, r#"document.querySelector('[data-rail-entry="resources"]') ? "up" : """#, "the host page");
    (app, Ctx { root })
}

/// Session 19: the Resources rail entry opens the native list (sections, subgroups, 40 pages since US-062) in the
/// host page itself; no embedded surface is added to the host window, and leaving adds none either.
fn s19_resources_the_rail_entry_opens_the_native_list_and_no_embedded_surface(app: &mut App<Wry>) {
    assert_eq!(host_webview_count(app), 1, "only the host page before the Resources view opens");
    eval_host(app, r#"(document.querySelector('[data-rail-entry="resources"]').click(), "clicked")"#);
    let counts = wait_host(
        app,
        r#"(() => { const v = document.querySelector('.outlet [data-view="resources"]'); if (!v) return ""; return [v.querySelectorAll("h2[data-group-title]").length, v.querySelectorAll("h3[data-group-title]").length, v.querySelectorAll(".list-row").length].join(","); })()"#,
        "the Resources list",
    );
    // Session 22 (ruling F): Mawlid section added, the two memorisation guides removed.
    // US-062: the group of 8 Ramadan qasidahs added.
    assert_eq!(counts, "3,10,40", "three sections, ten subgroups, 40 items");
    pump(app, Duration::from_millis(500));
    assert_eq!(host_webview_count(app), 1, "no child webview is added for Resources");
    assert!(app.get_webview(SUNNAH_LABEL).is_none(), "no embedded surface exists");
    eval_host(app, r#"(document.querySelector('[data-rail="home"]').click(), "home")"#);
    pump(app, Duration::from_millis(200));
    assert_eq!(host_webview_count(app), 1);
}

/// Put the installer's resource where this test binary's app looks for it. `tauri-build` copies
/// resources next to the app binary (`target/debug/assets/...`), but a test binary resolves its
/// resource folder from its own location: its own folder inside a cargo target folder, else on
/// Linux `<binary folder>/../lib/<product name>` when that exists, else `/usr/lib/<product name>`
/// (cargo builds these test binaries under `target/debug/build/.../out`, which is the second case
/// once the folder exists). Nothing is written outside the build folder.
fn place_resource(app: &App<Wry>, rel: &str, bytes: &[u8]) {
    let exe = std::env::current_exe().unwrap();
    let exe_dir = exe.parent().unwrap().to_path_buf();
    let resolved = app.path().resource_dir().expect("resource folder");
    let target = if resolved.starts_with(&exe_dir) { resolved } else { exe_dir.join("..").join("lib").join(&app.package_info().name) };
    if std::fs::read(target.join(rel)).ok().as_deref() != Some(bytes) {
        std::fs::create_dir_all(target.join(rel).parent().unwrap()).unwrap();
        std::fs::write(target.join(rel), bytes).unwrap();
    }
    let now = app.path().resource_dir().expect("resource folder");
    assert_eq!(std::fs::read(now.join(rel)).ok().as_deref(), Some(bytes), "the app's resource folder {} holds the PDF", now.display());
}

/// The Qasidah view's bundled PDF through the real command, from the real host page: the installer's
/// resource arrives byte for byte, and the audience page is refused.
fn s17_qasidah_the_host_page_reads_the_bundled_pdf_through_the_real_command(app: &mut App<Wry>) {
    let rel = "assets/qasidah/Mawlid_Recharge_Revamp_MASTER_updated_05.06.26.pdf";
    let expected = std::fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(rel)).unwrap();
    place_resource(app, rel, &expected);
    let js = r#"(() => { if (window.__s17pdf === undefined) { window.__s17pdf = ""; window.__TAURI_INTERNALS__.invoke("bundled_pdf_read", { source: "qasidah" }).then((b) => { const u = new Uint8Array(b); let h = 0; for (const x of u) h = (h * 31 + x) >>> 0; window.__s17pdf = u.length + ":" + h; }, (e) => (window.__s17pdf = "refused: " + e)); return ""; } return window.__s17pdf; })()"#;
    let got = wait(app, "the bundled PDF from the host page", |app| eval_host(app, js).filter(|v| !v.is_empty()));
    let mut h: u32 = 0;
    for x in &expected {
        h = h.wrapping_mul(31).wrapping_add(u32::from(*x));
    }
    assert_eq!(got, format!("{}:{}", expected.len(), h), "the host page gets the exact bytes");
    let js = r#"(() => { if (window.__s17aud === undefined) { window.__s17aud = ""; window.__TAURI_INTERNALS__.invoke("bundled_pdf_read", { source: "qasidah" }).then(() => (window.__s17aud = "ALLOWED"), (e) => (window.__s17aud = "refused: " + e)); return ""; } return window.__s17aud; })()"#;
    let audience = app.get_webview(AUDIENCE_LABEL).expect("audience page");
    let aud = wait(app, "the audience page's attempt", |app| {
        let w = audience.clone();
        eval_in(app, move |js, cb| w.eval_with_callback(js, cb).expect("evaluate"), js).filter(|v| !v.is_empty())
    });
    assert!(aud.starts_with("refused"), "the audience page cannot read it: {aud}");
}

fn main() {
    let (mut app, ctx) = setup();
    s19_resources_the_rail_entry_opens_the_native_list_and_no_embedded_surface(&mut app);
    println!("test s19_resources_the_rail_entry_opens_the_native_list_and_no_embedded_surface ... ok");
    s17_qasidah_the_host_page_reads_the_bundled_pdf_through_the_real_command(&mut app);
    println!("test s17_qasidah_the_host_page_reads_the_bundled_pdf_through_the_real_command ... ok");
    let _ = std::fs::remove_dir_all(&ctx.root);
    println!("test result: ok. 2 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
