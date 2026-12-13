//! Session 30 (launch hang, US-053-AC1 and US-050-AC1) on the real runtime (Wry + WebKitGTK).
//!
//! At launch with tablet displays on, the host page calls `remote_apply` (an async command: Tauri
//! runs it on a runtime thread) and then `remote_status` (a sync command: it runs on the main
//! thread). Session 29's `remote_apply` read the audience window's size while it held the
//! controller lock; off the main thread a window getter waits for the main thread to answer, while
//! the main thread waited in `remote_status` for that same lock: the event loop stopped and the
//! app never opened. This test makes that overlap on purpose, every run: `remote_apply` on a
//! spawned thread (as Tauri runs an async command), `remote_status` on the main thread while it
//! runs, then the loop is pumped. Both must return within 2 s. A watchdog ends the process with a
//! failure after a few seconds, so a deadlock fails CI instead of hanging it.
//!
//! Needs a display: CI runs it under `xvfb-run`. With no display this test FAILS; it never skips.
//! One test, run on the harness's test thread with `Builder::any_thread` (GTK is used from that
//! one thread only), as `us_051_stage_real_window.rs` does.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::remote::{self, RemoteState};
use revamp_presenter_lib::windows::{apply_audience, AudienceGuard, AudienceSpec};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};
use tauri::{App, Manager, Wry};

/// Both calls must be back within this.
const LIMIT: Duration = Duration::from_secs(2);
/// The watchdog fails the run once the race has not finished within this.
const WATCHDOG: Duration = Duration::from_secs(6);
const AUDIENCE_W: f64 = 1000.0;
const AUDIENCE_H: f64 = 600.0;

fn pump(app: &mut App<Wry>, for_how_long: Duration) {
    let until = Instant::now() + for_how_long;
    while Instant::now() < until {
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// The audience window at a known size (the getter path `remote_apply` takes needs one).
fn audience_at_known_size(app: &mut App<Wry>) {
    let guard = app.state::<AudienceGuard>();
    let spec = AudienceSpec::Fallback { title: "Revamp Presenter: Audience".into(), width: AUDIENCE_W, height: AUDIENCE_H };
    apply_audience(app.handle(), &guard, &spec).expect("apply the placement");
    let until = Instant::now() + Duration::from_secs(5);
    loop {
        pump(app, Duration::from_millis(20));
        let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
        let a = audience.inner_size().unwrap().to_logical::<f64>(audience.scale_factor().unwrap());
        if (a.width, a.height) == (AUDIENCE_W, AUDIENCE_H) || Instant::now() > until {
            assert_eq!((a.width, a.height), (AUDIENCE_W, AUDIENCE_H), "the audience window took the size");
            return;
        }
    }
}

fn free_port() -> u16 {
    TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap().local_addr().unwrap().port()
}

/// The first `data:` event a new `/stream` client receives: the state kept last.
fn first_event(port: u16) -> Value {
    let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).expect("the server is running");
    s.write_all(b"GET /stream HTTP/1.1\r\n\r\n").unwrap();
    s.set_read_timeout(Some(Duration::from_millis(100))).unwrap();
    let (mut text, start, mut buf) = (String::new(), Instant::now(), [0u8; 65536]);
    while start.elapsed() < Duration::from_secs(5) && !text.contains("\n\n") {
        if let Ok(n) = s.read(&mut buf) {
            text.push_str(&String::from_utf8_lossy(&buf[..n]));
        }
    }
    let line = text.lines().find_map(|l| l.strip_prefix("data: ")).expect("one event");
    serde_json::from_str(line).expect("json event")
}

/// Fail the whole run (not hang it) when `done` is not set within `WATCHDOG`.
fn watchdog(done: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        let start = Instant::now();
        while start.elapsed() < WATCHDOG {
            if done.load(Ordering::SeqCst) {
                return;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        // Straight to stderr: the harness captures `eprintln!` and would drop it on exit.
        let _ = writeln!(std::io::stderr(), "S30 WATCHDOG: remote_apply and remote_status did not both return within {WATCHDOG:?}: the main thread is deadlocked");
        std::process::exit(101);
    });
}

// S30 launch hang (US-053-AC1, US-050-AC1)
#[test]
fn s30_remote_apply_and_status_at_launch_do_not_deadlock() {
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default().any_thread())
        .build(tauri::generate_context!())
        .expect("app builds on the real runtime");
    #[allow(deprecated)]
    app.run_iteration(|_, _| {});
    pump(&mut app, Duration::from_millis(200));
    // `remote_apply` reads the audience window's size when turning on: make sure there is one.
    audience_at_known_size(&mut app);
    // A state published while off (the hook skips the stage then); turning on gives it the stage.
    remote::published(app.handle(), &json!({"n": 1}));

    let done = Arc::new(AtomicBool::new(false));
    watchdog(done.clone());

    let port = free_port();
    let handle = app.handle().clone();
    let (started_tx, started_rx) = mpsc::channel();
    let (result_tx, result_rx) = mpsc::channel();
    // As Tauri runs the async command: on another thread, while the main thread goes on.
    std::thread::spawn(move || {
        let host = handle.get_webview_window(HOST_LABEL).expect("host window");
        let state = handle.state::<RemoteState>();
        started_tx.send(()).unwrap();
        let t = Instant::now();
        let r = tauri::async_runtime::block_on(remote::remote_apply(host.as_ref().clone(), state, true, u32::from(port), "revamp".into()));
        result_tx.send((r, t.elapsed())).unwrap();
    });
    started_rx.recv().unwrap();
    // Let `remote_apply` get as far as it goes without the main thread.
    std::thread::sleep(Duration::from_millis(100));

    // As the host page's status poll does: the sync command, on the main thread.
    let t = Instant::now();
    let host = app.get_webview_window(HOST_LABEL).expect("host window");
    let status = remote::remote_status(host.as_ref().clone(), app.state::<RemoteState>()).expect("the host may read the status");
    let status_took = t.elapsed();
    assert!(status_took < LIMIT, "remote_status took {status_took:?}");
    assert!(status.get("running").is_some(), "{status}");

    // The main loop goes on and answers the window getter; `remote_apply` returns.
    let until = Instant::now() + LIMIT;
    let (applied, apply_took) = loop {
        if let Ok(r) = result_rx.try_recv() {
            break r;
        }
        assert!(Instant::now() < until, "remote_apply did not return within {LIMIT:?}");
        pump(&mut app, Duration::from_millis(10));
    };
    done.store(true, Ordering::SeqCst);
    assert!(apply_took < LIMIT, "remote_apply took {apply_took:?}");
    let applied = applied.expect("the host may turn tablet displays on");
    assert_eq!(applied["running"], json!(true), "{applied}");
    assert_eq!(remote::remote_status(host.as_ref().clone(), app.state::<RemoteState>()).unwrap()["running"], json!(true));

    // Behaviour as before: the state kept while off gets the audience window's size on turning on.
    let event = first_event(port);
    assert_eq!(event["view"], json!({"n": 1}));
    assert_eq!(event["stage"], json!({"width": AUDIENCE_W as u64, "height": AUDIENCE_H as u64}), "the audience window's inner size");

    let off = tauri::async_runtime::block_on(remote::remote_apply(host.as_ref().clone(), app.state::<RemoteState>(), false, u32::from(port), "revamp".into())).unwrap();
    assert_eq!(off["running"], json!(false));
    // Leave GTK as it is: the process ends right after this one test.
    std::mem::forget(app);
}
