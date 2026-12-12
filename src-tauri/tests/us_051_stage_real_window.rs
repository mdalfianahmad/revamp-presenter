//! US-051-AC7 on the real runtime (Wry + WebKitGTK): each published state carries the audience
//! window's inner size, found through the app's real lookup of the audience window, and `null`
//! once that window is gone. Needs a display: CI runs it under `xvfb-run`. With no display this
//! test FAILS; it never skips. One test, run on the harness's test thread with
//! `Builder::any_thread` (GTK is used from that one thread only), so the standard harness
//! reports it.
//!
//! The audience window is given a size (1000 x 600) that differs from the host window's
//! (1280 x 800), so reading the wrong window cannot pass. The state goes through
//! `remote::published`, the one hook `presenting_publish` calls, and is read back from the real
//! server's `/stream` on 127.0.0.1.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::remote::{self, RemoteState};
use revamp_presenter_lib::windows::{apply_audience, AudienceGuard, AudienceSpec};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::time::{Duration, Instant};
use tauri::{App, Manager, Wry};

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

fn apply(app: &mut App<Wry>, spec: &AudienceSpec) {
    let guard = app.state::<AudienceGuard>();
    apply_audience(app.handle(), &guard, spec).expect("apply the placement");
    pump(app, Duration::from_millis(200));
}

/// Apply the fallback placement at the test's size and pump until the window reports it (X
/// applies a resize asynchronously; 5 s at most).
fn audience_at_known_size(app: &mut App<Wry>) {
    apply(app, &AudienceSpec::Fallback { title: "Revamp Presenter: Audience".into(), width: AUDIENCE_W, height: AUDIENCE_H });
    let until = Instant::now() + Duration::from_secs(5);
    loop {
        let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
        let a = audience.inner_size().unwrap().to_logical::<f64>(audience.scale_factor().unwrap());
        if (a.width, a.height) == (AUDIENCE_W, AUDIENCE_H) || Instant::now() > until {
            assert_eq!((a.width, a.height), (AUDIENCE_W, AUDIENCE_H), "the audience window took the size");
            return;
        }
        pump(app, Duration::from_millis(20));
    }
}

fn free_port() -> u16 {
    TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap().local_addr().unwrap().port()
}

/// The first `data:` event a new `/stream` client receives: the state published last.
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

fn remote_apply(app: &App<Wry>, enabled: bool, port: u16) -> Value {
    let host = app.get_webview_window(HOST_LABEL).expect("host window");
    let state = app.state::<RemoteState>();
    tauri::async_runtime::block_on(remote::remote_apply(host.as_ref().clone(), state, enabled, u32::from(port), "revamp".into()))
        .expect("the host may turn tablet displays on")
}

// US-051-AC7
#[test]
fn us_051_ac7_published_stage_is_the_real_audience_windows_inner_size_and_null_once_it_is_closed() {
    let mut app = revamp_presenter_lib::build_app(tauri::Builder::default().any_thread())
        .build(tauri::generate_context!())
        .expect("app builds on the real runtime");
    #[allow(deprecated)]
    app.run_iteration(|_, _| {});
    pump(&mut app, Duration::from_millis(200));

    // The audience window at a known size, unlike the host window's.
    audience_at_known_size(&mut app);
    let audience = app.get_webview_window(AUDIENCE_LABEL).expect("audience window");
    let a = audience.inner_size().unwrap().to_logical::<f64>(audience.scale_factor().unwrap());
    let host = app.get_webview_window(HOST_LABEL).expect("host window");
    let h = host.inner_size().unwrap().to_logical::<f64>(host.scale_factor().unwrap());
    assert_ne!((h.width, h.height), (a.width, a.height), "host and audience sizes differ, so the test tells them apart");

    let port = free_port();
    assert_eq!(remote_apply(&app, true, port)["running"], json!(true));

    // Publish through the hook `presenting_publish` calls: the stage is the audience window's size.
    remote::published(app.handle(), &json!({"n": 1}));
    let event = first_event(port);
    assert_eq!(event["view"], json!({"n": 1}));
    assert_eq!(event["stage"], json!({"width": AUDIENCE_W as u64, "height": AUDIENCE_H as u64}), "the audience window's inner size");

    // Close the audience window (US-036 "none"): the real lookup finds no window, the stage is null.
    apply(&mut app, &AudienceSpec::None);
    assert!(app.get_webview_window(AUDIENCE_LABEL).is_none(), "the audience window is gone");
    remote::published(app.handle(), &json!({"n": 2}));
    let event = first_event(port);
    assert_eq!(event["view"], json!({"n": 2}));
    assert_eq!(event["stage"], Value::Null, "no audience window: the stage is null");

    // A new audience window: the stage follows it again.
    audience_at_known_size(&mut app);
    remote::published(app.handle(), &json!({"n": 3}));
    let event = first_event(port);
    assert_eq!(event["stage"], json!({"width": AUDIENCE_W as u64, "height": AUDIENCE_H as u64}));

    assert_eq!(remote_apply(&app, false, port)["running"], json!(false));
    // Leave GTK as it is: the process ends right after this one test.
    std::mem::forget(app);
}
