//! US-034-AC2, US-036-AC4, US-035-AC1, US-035-AC3 and US-035-AC4 on the real runtime (Wry + WebKitGTK): the audience
//! window code in `src-tauri/src/windows.rs` leaves exactly one audience window after 20 changes,
//! builds the fallback window as specified, and tells a window the app closed apart from one the
//! person closed. Needs a display: CI runs it under `xvfb-run`. Custom harness (`harness = false`)
//! because GTK must run on the main thread. With no display this test FAILS; it never skips.
//!
//! Observation limits (no window manager under Xvfb in CI): whether the window really fills a
//! second monitor is not observable here; that stays `[manual]` (docs/MANUAL-CHECKS.md, session 4). What is
//! observed: how many audience windows exist, whether each is decorated, its title and size, and
//! which close events the host receives.

use presenter_core::windows::AUDIENCE_LABEL;
use presenter_core::windows::HOST_LABEL;
use revamp_presenter_lib::windows::{apply_audience, monitors_list, AudienceGuard, AudienceSpec, AUDIENCE_CLOSED_EVENT};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{App, Listener, Manager, Wry};

const FALLBACK_TITLE: &str = "Revamp Presenter: Audience";

fn pump(app: &mut App<Wry>, for_how_long: Duration) {
    let until = Instant::now() + for_how_long;
    while Instant::now() < until {
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        std::thread::sleep(Duration::from_millis(5));
    }
}

fn audience_count(app: &App<Wry>) -> usize {
    app.webview_windows().keys().filter(|l| l.as_str() == AUDIENCE_LABEL).count()
}

fn fullscreen() -> AudienceSpec {
    AudienceSpec::Fullscreen { x: 0, y: 0 }
}
fn fallback() -> AudienceSpec {
    AudienceSpec::Fallback { title: FALLBACK_TITLE.into(), width: 1280.0, height: 720.0 }
}

fn apply(app: &mut App<Wry>, spec: &AudienceSpec) {
    let guard = app.state::<AudienceGuard>();
    apply_audience(app.handle(), &guard, spec).expect("apply the placement");
    pump(app, Duration::from_millis(60));
}

// US-034-AC2
fn us_034_ac2_real_monitor_list_has_a_primary_and_names_the_monitor_holding_the_host_window(app: &mut App<Wry>) {
    let host = app.get_webview_window(HOST_LABEL).expect("host window");
    let report = tauri::async_runtime::block_on(monitors_list(host.as_ref().clone())).expect("the host may list monitors");
    let monitors = report["monitors"].as_array().expect("a monitor list");
    assert!(!monitors.is_empty(), "at least one monitor is listed");
    for m in monitors {
        assert!(m["width"].as_u64().unwrap() > 0 && m["height"].as_u64().unwrap() > 0, "each monitor has a size: {m}");
        assert!(m["scale"].as_f64().unwrap() > 0.0);
        assert!(m["name"].is_string(), "each monitor has a name (maybe empty): {m}");
    }
    assert_eq!(monitors.iter().filter(|m| m["primary"] == true).count(), 1, "exactly one primary monitor");
    let at = report["hostIndex"].as_u64().expect("the monitor holding the host window is found") as usize;
    assert!(at < monitors.len());
    // The audience window may not list monitors (host only, defence in depth).
    let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
    assert!(tauri::async_runtime::block_on(monitors_list(audience.as_ref().clone())).is_err(), "only the host window may list monitors");
}

// US-036-AC4
fn us_036_ac4_twenty_changes_leave_exactly_one_audience_window(app: &mut App<Wry>) {
    assert_eq!(audience_count(app), 1, "the app starts with one audience window");

    // 20 changes in a row: every kind, including closing and re-creating the window.
    let sequence = [fullscreen(), fallback(), AudienceSpec::None, fallback(), fullscreen()];
    for round in 0..20 {
        let spec = &sequence[round % sequence.len()];
        apply(app, spec);
        let expected = if *spec == AudienceSpec::None { 0 } else { 1 };
        assert_eq!(audience_count(app), expected, "after change {round} ({spec:?})");
    }
    // Same spec twice in a row, then the last one decides.
    apply(app, &fullscreen());
    apply(app, &fullscreen());
    assert_eq!(audience_count(app), 1, "the same placement twice is still one window");
    let w = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
    assert!(!w.is_decorated().unwrap(), "the fullscreen audience window is borderless (US-034-AC4)");
    apply(app, &AudienceSpec::None);
    assert_eq!(audience_count(app), 0, "none closes it");
}

// US-035-AC1
fn us_035_ac1_fallback_window_is_a_normal_resizable_1280x720_window_with_its_title(app: &mut App<Wry>) {
    // Start from the borderless one, so the change to a normal window is observed.
    apply(app, &fullscreen());
    apply(app, &fallback());
    let w = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
    assert_eq!(w.title().unwrap(), FALLBACK_TITLE);
    assert!(w.is_decorated().unwrap(), "a normal window has a title bar");
    assert!(w.is_resizable().unwrap(), "a normal window is resizable");
    assert!(!w.is_fullscreen().unwrap());
    let scale = w.scale_factor().unwrap();
    let size = w.inner_size().unwrap().to_logical::<f64>(scale);
    assert_eq!((size.width, size.height), (1280.0, 720.0), "inner size is 1280x720");
}

// US-035-AC4
fn us_035_ac4_fallback_and_fullscreen_windows_load_the_same_audience_page(app: &mut App<Wry>) {
    apply(app, &fullscreen());
    let in_fullscreen = app.get_webview_window(AUDIENCE_LABEL).expect("audience window").url().unwrap().path().to_string();
    apply(app, &fallback());
    let in_fallback = app.get_webview_window(AUDIENCE_LABEL).expect("audience window").url().unwrap().path().to_string();
    assert_eq!(in_fullscreen, in_fallback, "both kinds load the same page, so they render the same state");
    assert!(in_fallback.ends_with("audience.html"), "that page is the audience page, got {in_fallback}");
}

// US-035-AC3
fn us_035_ac3_only_the_person_closing_the_audience_window_reaches_the_host(app: &mut App<Wry>) {
    let closed_by_user = Arc::new(AtomicUsize::new(0));
    let counter = closed_by_user.clone();
    app.listen_any(AUDIENCE_CLOSED_EVENT, move |_| {
        counter.fetch_add(1, Ordering::SeqCst);
    });

    // The app moves, changes and closes the window: none of it is a user close.
    apply(app, &fallback());
    apply(app, &fullscreen());
    apply(app, &fallback());
    apply(app, &AudienceSpec::None);
    assert_eq!(audience_count(app), 0);
    assert_eq!(closed_by_user.load(Ordering::SeqCst), 0, "the app's own changes and close send no user-close event");

    // The person closes the window.
    apply(app, &fallback());
    let w = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
    w.close().expect("the person closes the window");
    pump(app, Duration::from_millis(300));
    assert_eq!(audience_count(app), 0, "the window is gone");
    assert_eq!(closed_by_user.load(Ordering::SeqCst), 1, "exactly one user-close event reaches the host");

    // The listener still works for the next window (one that was re-created after the close).
    apply(app, &fallback());
    app.get_webview_window(AUDIENCE_LABEL).unwrap().close().unwrap();
    pump(app, Duration::from_millis(300));
    assert_eq!(closed_by_user.load(Ordering::SeqCst), 2);
}

fn main() {
    // GTK allows one event loop per process: one app, and the tests run on it in turn, each
    // starting from whatever window state the one before left (every test sets its own first).
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default())
        .build(tauri::generate_context!())
        .expect("app builds on the real runtime");
    pump(&mut app, Duration::from_millis(200));
    assert_eq!(audience_count(&app), 1, "the app starts with one audience window");
    let tests: [(&str, fn(&mut App<Wry>)); 5] = [
        ("us_034_ac2_real_monitor_list_has_a_primary_and_names_the_monitor_holding_the_host_window", us_034_ac2_real_monitor_list_has_a_primary_and_names_the_monitor_holding_the_host_window),
        ("us_036_ac4_twenty_changes_leave_exactly_one_audience_window", us_036_ac4_twenty_changes_leave_exactly_one_audience_window),
        ("us_035_ac1_fallback_window_is_a_normal_resizable_1280x720_window_with_its_title", us_035_ac1_fallback_window_is_a_normal_resizable_1280x720_window_with_its_title),
        ("us_035_ac4_fallback_and_fullscreen_windows_load_the_same_audience_page", us_035_ac4_fallback_and_fullscreen_windows_load_the_same_audience_page),
        ("us_035_ac3_only_the_person_closing_the_audience_window_reaches_the_host", us_035_ac3_only_the_person_closing_the_audience_window_reaches_the_host),
    ];
    for (name, test) in tests {
        test(&mut app);
        println!("test {name} ... ok");
    }
    println!("test result: ok. {} passed; 0 failed", tests.len());
    // Exit without tearing down GTK from a test binary.
    std::process::exit(0);
}
