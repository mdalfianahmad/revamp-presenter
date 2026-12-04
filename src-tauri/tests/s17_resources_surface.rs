//! Session 17, Alfian's request of 4 December 2026 (no PRD criterion): the Resources view's
//! embedded surface on the real runtime (Wry + WebKitGTK), as the shipped host page makes it. The
//! Resources view is the same embedded-site view and the same native surface as the Sunnah view
//! (`src/embed/EmbedView.tsx`, `src-tauri/src/sunnah.rs`), opened from the rail entry with config
//! `resourcesSite`. Needs a display: CI runs it under `xvfb-run`. Custom harness (`harness = false`)
//! because GTK must run on the main thread. With no display this test FAILS; it never skips.
//!
//! The app starts with a config whose `resourcesSite.url` is a local fixture server standing in for
//! www.revamp.sg (the real page is a manual check): `resourcesSite.allowedHosts` is `["127.0.0.1"]`,
//! so `localhost` (the same server) is a host that is NOT allowed. Checked, as for Sunnah: one child
//! webview in the host window over the view area loading the URL; the configured selectors hidden
//! after each load; a host not allowed never reached and logged `RESOURCES-NAV`; a page in the
//! surface that tries app commands gets no access; leaving the view closes the surface and the
//! audience window never has one. The config-change and owned-window-fallback checks of
//! `us_037_sunnah_surface.rs` exercise native code that does not depend on the view and are not
//! repeated here.
//!
//! A debug test build loads the configured `devUrl`, so this test serves `dist/` there itself.
//! App config and data go to a temporary `XDG_CONFIG_HOME` / `XDG_DATA_HOME`.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::sunnah::{mechanism, open_surface, Bounds, Mechanism, SunnahState, SurfaceSpec, SUNNAH_FALLBACK_LABEL, SUNNAH_LABEL};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{App, Manager, Webview, Wry};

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

/// A page in the surface that tries app commands and reports what happened to the server.
const PROBE_PAGE: &str = r#"<!doctype html><html><head><meta charset="utf-8"><title>probe</title></head><body><p id="p">probe</p>
<script>
(async () => {
  const report = (k, v) => fetch("/report?" + k + "=" + encodeURIComponent(v)).catch(() => {});
  const t = window.__TAURI_INTERNALS__;
  report("internals", typeof t);
  for (const [cmd, args] of [["config_load", {}], ["presenting_publish", { state: { audience: "live", live: null, keyboard: "on" } }], ["config_save", { text: "{\"configVersion\":2}", knownVersion: 2 }], ["sunnah_close", {}]]) {
    let outcome;
    try {
      if (!t || typeof t.invoke !== "function") outcome = "no-api";
      else { await t.invoke(cmd, args); outcome = "ALLOWED"; }
    } catch (e) { outcome = "refused"; }
    report(cmd, outcome);
  }
  report("done", "1");
})();
</script></body></html>"#;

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

fn eval_webview(app: &mut App<Wry>, webview: &Webview<Wry>, js: &str) -> Option<String> {
    let w = webview.clone();
    eval_in(app, move |js, cb| w.eval_with_callback(js, cb).expect("evaluate in the surface"), js)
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

/// The display of each selector in the page, joined by commas ("missing" when absent).
fn displays_js(selectors: &[&str]) -> String {
    let list = serde_json::to_string(selectors).unwrap();
    format!(r#"(() => {{ if (document.readyState !== "complete") return ""; return {list}.map((s) => {{ const e = document.querySelector(s); return e ? getComputedStyle(e).display : "missing"; }}).join(","); }})()"#)
}

fn host_webview_count(app: &App<Wry>) -> usize {
    app.get_window(HOST_LABEL).expect("host window").webviews().len()
}

fn log_text(root: &Path) -> String {
    fn walk(dir: &Path, out: &mut String) {
        for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let p = entry.path();
            if p.is_dir() {
                walk(&p, out);
            } else if p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.ends_with(".log")) {
                out.push_str(&std::fs::read_to_string(&p).unwrap_or_default());
            }
        }
    }
    let mut out = String::new();
    walk(root, &mut out);
    out
}

const HIDE: [&str; 3] = ["#footer", "nav.topnav", r#".banner[data-kind="donate"]"#];
const KEEP: [&str; 3] = ["#search", "#results", ".sidePanel"];

struct Ctx {
    root: PathBuf,
    config_dir: PathBuf,
    site: String,
    seen: Requests,
}

fn setup() -> (App<Wry>, Ctx) {
    let root = std::env::temp_dir().join(format!("s17-resources-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let fixtures: PathBuf = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/sunnah").canonicalize().expect("tests/fixtures/sunnah");

    // The stand-in for www.revamp.sg.
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind the fixture server");
    let port = listener.local_addr().unwrap().port();
    let seen: Requests = Arc::new(Mutex::new(Vec::new()));
    serve(listener, fixtures, vec![("probe.html", PROBE_PAGE.to_string())], Some(seen.clone()));
    let site = format!("http://127.0.0.1:{port}");

    // Config before start: the app reads it once; missing keys get their defaults.
    let config_dir = root.join("config").join("sg.revamp.presenter");
    std::fs::create_dir_all(&config_dir).unwrap();
    std::fs::create_dir_all(root.join("data")).unwrap();
    let config = serde_json::json!({
        "configVersion": 2,
        "resourcesSite": { "url": format!("{site}/page-1.html"), "hideSelectors": HIDE, "allowedHosts": ["127.0.0.1"] }
    });
    std::fs::write(config_dir.join("config.json"), config.to_string()).unwrap();
    // Set before any thread starts (custom harness, main thread).
    std::env::set_var("XDG_DATA_HOME", root.join("data"));
    std::env::set_var("XDG_CONFIG_HOME", root.join("config"));

    let context = tauri::generate_context!();
    serve_dist(&context);
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default()).build(context).expect("app builds on the real runtime");
    pump(&mut app, Duration::from_millis(200));
    wait_host(&mut app, r#"document.querySelector('[data-rail-entry="resources"]') ? "up" : """#, "the host page");
    (app, Ctx { root, config_dir, site, seen })
}

fn open_view(app: &mut App<Wry>) -> Webview<Wry> {
    eval_host(app, r#"(document.querySelector('[data-rail-entry="resources"]').click(), "clicked")"#);
    wait_host(app, r#"document.querySelector('[data-resources-state="ready"]') ? "ready" : """#, "the Resources view ready");
    app.get_webview(SUNNAH_LABEL).expect("the embedded surface exists")
}

fn leave_view(app: &mut App<Wry>) {
    eval_host(app, r#"(document.querySelector('[data-rail="home"]').click(), "home")"#);
    wait(app, "the surface closed", |app| app.get_webview(SUNNAH_LABEL).is_none().then_some(()));
    pump(app, Duration::from_millis(200));
}

fn s17_resources_the_view_adds_one_child_webview_to_the_host_window_over_its_area_loading_its_url(app: &mut App<Wry>, ctx: &Ctx) -> Webview<Wry> {
    assert_eq!(host_webview_count(app), 1, "no surface before the Resources view opens");
    let child = open_view(app);
    assert_eq!(child.window().label(), HOST_LABEL, "the surface is inside the host window");
    assert_eq!(host_webview_count(app), 2, "the host window holds the host page and the surface");
    assert_eq!(mechanism(&app.state::<SunnahState>()), Some(Mechanism::ChildWebview), "the spike (b) mechanism is used");
    assert!(app.get_webview_window(SUNNAH_FALLBACK_LABEL).is_none(), "no fallback window when the child webview works");
    assert_eq!(child.url().unwrap().as_str(), format!("{}/page-1.html", ctx.site), "the surface loads sunnah.url");
    let area = wait_host(app, r#"(() => { const r = document.querySelector("[data-resources-area]").getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(","); })()"#, "the view area");
    let scale = app.get_window(HOST_LABEL).unwrap().scale_factor().unwrap();
    let b = child.bounds().unwrap();
    let (pos, size) = (b.position.to_logical::<f64>(scale), b.size.to_logical::<f64>(scale));
    let got = [pos.x, pos.y, size.width, size.height].map(|v| (v.round() as i64).to_string()).join(",");
    assert_eq!(got, area, "the surface covers the view area exactly");
    println!("surface bounds {got} = view area {area}");
    // The host page's own commands keep working while the surface is in its window.
    let js = r#"(() => { if (window.__s17cmd === undefined) { window.__s17cmd = ""; window.__TAURI_INTERNALS__.invoke("config_load").then(() => (window.__s17cmd = "ok"), (e) => (window.__s17cmd = "refused: " + e)); return ""; } return window.__s17cmd; })()"#;
    let host_cmd = wait(app, "a host command while the surface is open", |app| eval_host(app, js).filter(|v| !v.is_empty()));
    assert_eq!(host_cmd, "ok", "the host page's commands still work with the surface inside its window");
    child
}

fn s17_resources_the_configured_selectors_are_hidden_in_the_real_webview_after_each_load(app: &mut App<Wry>, child: &Webview<Wry>) {
    let all: Vec<&str> = HIDE.iter().chain(KEEP.iter()).copied().collect();
    let first = wait(app, "the first page's styles", |app| eval_webview(app, child, &displays_js(&all)).filter(|v| !v.is_empty()));
    assert_eq!(&first.split(',').collect::<Vec<_>>()[..3], ["none"; 3], "every configured selector is hidden: {first}");
    assert!(!first.split(',').skip(3).any(|d| d == "none" || d == "missing"), "the rest shows: {first}");
    eval_webview(app, child, r#"(document.getElementById("next").click(), "next")"#);
    let second = wait(app, "the second page's styles", |app| {
        if !child.url().map(|u| u.path() == "/page-2.html").unwrap_or(false) {
            return None;
        }
        eval_webview(app, child, &displays_js(&all)).filter(|v| !v.is_empty())
    });
    assert_eq!(&second.split(',').collect::<Vec<_>>()[..3], ["none"; 3], "hidden again after the next page load: {second}");
    println!("first page {first}; second page {second}");
}

fn s17_resources_a_host_not_allowed_is_never_reached_and_is_logged_resources_nav(app: &mut App<Wry>, ctx: &Ctx, child: &Webview<Wry>) {
    eval_webview(app, child, r#"(location.href = location.href.replace("127.0.0.1", "localhost").replace("page-2.html", "blocked.html"), "go")"#);
    pump(app, Duration::from_millis(1500));
    assert!(!ctx.seen.lock().unwrap().iter().any(|t| t.contains("blocked.html")), "the blocked page was never requested");
    assert_eq!(child.url().unwrap().path(), "/page-2.html", "the surface stays where it was");
    let logged = wait(app, "the RESOURCES-NAV log line", |_| {
        log_text(&ctx.root.join("data")).lines().find(|l| l.contains("RESOURCES-NAV") && l.contains("blocked.html")).map(str::to_string)
    });
    println!("log: {logged}");
}

/// The published presenting state as JSON text, read through the host page.
fn published_state(app: &mut App<Wry>, key: &str) -> String {
    let js = format!(r#"(() => {{ const k = "{key}"; if (window[k] === undefined) {{ window[k] = ""; window.__TAURI_INTERNALS__.invoke("presenting_get").then((s) => (window[k] = "state:" + JSON.stringify(s))); return ""; }} return window[k]; }})()"#);
    wait(app, "the published state", |app| eval_host(app, &js).filter(|v| v.starts_with("state:")))
}

fn s17_resources_a_page_in_the_surface_that_calls_app_commands_gets_no_access(app: &mut App<Wry>, ctx: &Ctx, child: &Webview<Wry>) {
    let before_config = std::fs::read_to_string(ctx.config_dir.join("config.json")).unwrap();
    let before_state = published_state(app, "__s17_before");
    eval_webview(app, child, &format!(r#"(location.href = "{}/probe.html", "go")"#, ctx.site));
    let reports = wait(app, "the probe page's report", |_| {
        let s = ctx.seen.lock().unwrap();
        s.iter().any(|t| t.starts_with("/report?done=")).then(|| s.iter().filter(|t| t.starts_with("/report?")).cloned().collect::<Vec<_>>())
    });
    println!("probe reports: {reports:?}");
    for cmd in ["config_load", "presenting_publish", "config_save", "sunnah_close"] {
        let line = reports.iter().find(|t| t.starts_with(&format!("/report?{cmd}="))).unwrap_or_else(|| panic!("a report for {cmd}"));
        assert!(!line.ends_with("=ALLOWED"), "the surface could call {cmd}: {line}");
    }
    pump(app, Duration::from_millis(300));
    assert!(app.get_webview(SUNNAH_LABEL).is_some(), "sunnah_close from the surface did nothing");
    assert_eq!(std::fs::read_to_string(ctx.config_dir.join("config.json")).unwrap(), before_config, "the config is unchanged");
    assert_eq!(published_state(app, "__s17_after"), before_state, "presenting state was not changed by the surface");
}

fn s17_resources_leaving_the_view_closes_the_surface_and_the_audience_never_has_one(app: &mut App<Wry>) {
    assert_eq!(app.get_window(AUDIENCE_LABEL).map(|w| w.webviews().len()), Some(1), "the audience window has no surface");
    leave_view(app);
    assert_eq!(host_webview_count(app), 1, "the surface is gone with the view");
    let host = app.get_window(HOST_LABEL).unwrap();
    let audience = app.get_window(AUDIENCE_LABEL).unwrap();
    let state = app.state::<SunnahState>();
    let spec = SurfaceSpec { url: "http://127.0.0.1:1/".into(), bounds: Bounds { x: 0.0, y: 0.0, width: 10.0, height: 10.0 }, script: String::new(), allowed_hosts: vec!["127.0.0.1".into()], visible: true };
    let refused = open_surface(&audience, &state, &spec, false).unwrap_err();
    assert!(refused.starts_with("SUNNAH-DENIED"), "never for the audience window: {refused}");
    assert_eq!(audience.webviews().len(), 1);
    let _ = host;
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
    let child = s17_resources_the_view_adds_one_child_webview_to_the_host_window_over_its_area_loading_its_url(&mut app, &ctx);
    println!("test s17_resources_the_view_adds_one_child_webview_to_the_host_window_over_its_area_loading_its_url ... ok");
    s17_resources_the_configured_selectors_are_hidden_in_the_real_webview_after_each_load(&mut app, &child);
    println!("test s17_resources_the_configured_selectors_are_hidden_in_the_real_webview_after_each_load ... ok");
    s17_resources_a_host_not_allowed_is_never_reached_and_is_logged_resources_nav(&mut app, &ctx, &child);
    println!("test s17_resources_a_host_not_allowed_is_never_reached_and_is_logged_resources_nav ... ok");
    s17_resources_a_page_in_the_surface_that_calls_app_commands_gets_no_access(&mut app, &ctx, &child);
    println!("test s17_resources_a_page_in_the_surface_that_calls_app_commands_gets_no_access ... ok");
    s17_resources_leaving_the_view_closes_the_surface_and_the_audience_never_has_one(&mut app);
    println!("test s17_resources_leaving_the_view_closes_the_surface_and_the_audience_never_has_one ... ok");
    s17_qasidah_the_host_page_reads_the_bundled_pdf_through_the_real_command(&mut app);
    println!("test s17_qasidah_the_host_page_reads_the_bundled_pdf_through_the_real_command ... ok");
    let _ = std::fs::remove_dir_all(&ctx.root);
    println!("test result: ok. 6 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
