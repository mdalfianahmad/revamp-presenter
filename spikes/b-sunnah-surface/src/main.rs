//! Spike (b): can the host window carry a second web surface for sunnah.com with injected CSS?
//! Candidate: a child webview added to the host window (`unstable` feature).
//! Fallback: a separate small always-on-top window owned by the host (`parent`: owner on Windows,
//! child window on macOS, transient on Linux; `owner` exists only on Windows).
//! Run: `xvfb-run -a cargo run` (Linux) or `cargo run` (macOS / Windows). Prints one line per check.

use tauri::{LogicalPosition, LogicalSize, WebviewBuilder, WebviewUrl, WebviewWindowBuilder};

/// CSS injected before any page script runs. Selectors would come from config `sunnah.hideSelectors[]`.
const INJECT_CSS: &str = r#"
(() => {
  const css = "header, footer, nav { display: none !important; }";
  const add = () => { const s = document.createElement('style'); s.textContent = css; document.documentElement.appendChild(s); };
  if (document.documentElement) add(); else document.addEventListener('DOMContentLoaded', add);
})();
"#;

fn main() {
    let url = std::env::var("SPIKE_SUNNAH_URL").unwrap_or_else(|_| "https://sunnah.com/".into());
    tauri::Builder::default()
        .setup(move |app| {
            // The host window as the app builds it today: a WebviewWindow.
            let host = WebviewWindowBuilder::new(app, "host", WebviewUrl::App("index.html".into()))
                .title("spike host")
                .inner_size(1280.0, 800.0)
                .build()?;

            // Candidate: child webview over the Sunnah view area of the host window.
            let child = host.as_ref().window().add_child(
                WebviewBuilder::new("sunnah", WebviewUrl::External(url.parse().unwrap()))
                    .initialization_script(INJECT_CSS),
                LogicalPosition::new(92.0, 72.0),
                LogicalSize::new(1188.0, 728.0),
            );
            match &child {
                Ok(w) => println!("candidate child webview: OK label={} bounds={:?}", w.label(), w.bounds()),
                Err(e) => println!("candidate child webview: FAILED {e}"),
            }
            println!("host window webviews: {}", host.as_ref().window().webviews().len());

            // Fallback: separate always-on-top window owned by the host, no decorations.
            let fallback = WebviewWindowBuilder::new(app, "sunnah-fallback", WebviewUrl::External(url.parse().unwrap()))
                .initialization_script(INJECT_CSS)
                .decorations(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .inner_size(1188.0, 728.0)
                .position(92.0, 72.0)
                .parent(&host)?
                .build();
            match &fallback {
                Ok(w) => println!("fallback owned window: OK label={}", w.label()),
                Err(e) => println!("fallback owned window: FAILED {e}"),
            }

            // Screenshot flow needs to hide the surface (PRD 8.4).
            if let Ok(w) = child {
                println!("candidate hide(): {:?}", w.hide().map(|_| "OK"));
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(3));
                handle.exit(0);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("spike b failed to run");
}
