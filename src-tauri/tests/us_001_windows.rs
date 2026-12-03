//! Window creation through the real Tauri builder, on Tauri's mock runtime (no display needed).

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::build_app;
use tauri::Manager;
use tauri::test::{mock_builder, mock_context, noop_assets};

// US-001-AC1
#[test]
fn us_001_ac1_on_start_app_creates_host_and_audience_windows_host_showing_home() {
    let mut app = build_app(mock_builder())
        .build(mock_context(noop_assets()))
        .expect("app builds");
    // Start the (mock) event loop once: this is where Tauri runs `setup` on a real start.
    #[allow(deprecated)]
    app.run_iteration(|_, _| {});
    let host = app.get_webview_window(HOST_LABEL).expect("host window exists after start");
    // The mock runtime does not keep titles; the title is asserted on the real runtime in
    // tests/us_001_real_window.rs.
    let url = host.url().unwrap();
    // Tauri serves `index.html` (the host page, which opens on Home) at the app root.
    assert!(matches!(url.path(), "/" | "/index.html"), "host loads the Home page entry, got {url}");
    let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window exists after start");
    let audience_url = audience.url().expect("audience url");
    assert_eq!(audience_url.path(), "/audience.html", "audience loads only the audience page");
}
