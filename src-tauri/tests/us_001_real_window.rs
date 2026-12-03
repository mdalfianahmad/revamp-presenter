//! US-001-AC1 on the real runtime (Wry + WebKitGTK). Needs a display: CI runs it under
//! `xvfb-run`. Custom harness (`harness = false`) because GTK must run on the main thread.
//! With no display this test FAILS; it never skips.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use tauri::Manager;

// US-001-AC1
fn us_001_ac1_on_start_app_creates_host_window_titled_revamp_presenter_showing_home() {
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default())
        .build(tauri::generate_context!())
        .expect("app builds on the real runtime");
    // Start the event loop once: Tauri runs `setup` (which creates the windows) here.
    #[allow(deprecated)]
    app.run_iteration(|_, _| {});
    let host = app.get_webview_window(HOST_LABEL).expect("host window exists after start");
    assert_eq!(host.title().expect("read host title"), "Revamp Presenter");
    let url = host.url().expect("host url");
    // Tauri serves `index.html` (the host page, which opens on Home) at the app root.
    assert!(matches!(url.path(), "/" | "/index.html"), "host shows the Home page entry, got {url}");
    assert!(host.is_visible().expect("visibility"), "host window is shown");
    let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window exists after start");
    let audience_url = audience.url().expect("audience url");
    assert_eq!(audience_url.path(), "/audience.html", "audience loads only the audience page");
}

fn main() {
    us_001_ac1_on_start_app_creates_host_window_titled_revamp_presenter_showing_home();
    println!("test us_001_ac1_on_start_app_creates_host_window_titled_revamp_presenter_showing_home ... ok");
    println!("test result: ok. 1 passed; 0 failed");
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
