//! Session 16 (no PRD criterion: Alfian's request, 4 December 2026 — wheel on audience window):
//! US-001-AC3's one exception at the native boundary, on the mock runtime. The audience window may
//! send a wheel intent; the host window receives it as an event; presenting state is unchanged.
//! Nothing else passes: other windows cannot send it, and a malformed intent is refused.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::{build_app, AUDIENCE_WHEEL_EVENT};
use serde_json::{json, Value};
use std::sync::mpsc;
use std::time::Duration;
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::{App, Listener, Manager};

fn started_app() -> App<tauri::test::MockRuntime> {
    let mut app = build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
    #[allow(deprecated)]
    app.run_iteration(|_, _| {});
    app
}

fn invoke(app: &App<tauri::test::MockRuntime>, label: &str, cmd: &str, body: Value) -> Result<Value, Value> {
    let webview = app.get_webview_window(label).expect("window exists");
    get_ipc_response(
        &webview,
        InvokeRequest {
            cmd: cmd.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: "tauri://localhost".parse().unwrap(),
            body: InvokeBody::Json(body),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    )
    .map(|r| r.deserialize::<Value>().expect("json response"))
}

fn wheel_events(app: &App<tauri::test::MockRuntime>) -> mpsc::Receiver<Value> {
    let (tx, rx) = mpsc::channel();
    app.listen_any(AUDIENCE_WHEEL_EVENT, move |e| {
        let _ = tx.send(serde_json::from_str::<Value>(e.payload()).expect("json payload"));
    });
    rx
}

// US-001-AC3
#[test]
fn us_001_ac3_audience_wheel_intent_reaches_the_host_and_changes_no_state() {
    let app = started_app();
    let live = json!({"audience": "live", "live": {"kind": "text", "payload": {"html": "<p>x</p>", "zoom": 160, "scroll": 0}, "title": "T"}, "keyboard": "on"});
    invoke(&app, HOST_LABEL, "presenting_publish", json!({ "state": live })).expect("host may publish");
    let events = wheel_events(&app);

    invoke(&app, AUDIENCE_LABEL, "audience_wheel", json!({ "intent": {"deltaY": 100, "deltaMode": 0} })).expect("audience may send a wheel intent");
    let got = events.recv_timeout(Duration::from_secs(5)).expect("the host gets the intent");
    assert_eq!(got, json!({"deltaY": 100.0, "deltaMode": 0}));
    assert_eq!(invoke(&app, AUDIENCE_LABEL, "presenting_get", json!({})).unwrap(), live);
}

// US-001-AC3
#[test]
fn us_001_ac3_only_the_audience_window_may_send_and_only_a_wheel_intent() {
    let app = started_app();
    let events = wheel_events(&app);
    let denied = invoke(&app, HOST_LABEL, "audience_wheel", json!({ "intent": {"deltaY": 100, "deltaMode": 0} }));
    assert!(denied.unwrap_err().to_string().contains("WHEEL-DENIED"));
    for bad in [json!({"deltaY": 1, "deltaMode": 9}), json!({"deltaY": 1, "deltaMode": 0, "state": {}}), json!({"type": "stop"})] {
        let refused = invoke(&app, AUDIENCE_LABEL, "audience_wheel", json!({ "intent": bad }));
        assert!(refused.unwrap_err().to_string().contains("WHEEL-INVALID"));
    }
    assert!(events.recv_timeout(Duration::from_millis(300)).is_err(), "no intent reached the host");
    assert_eq!(invoke(&app, HOST_LABEL, "presenting_get", json!({})).unwrap(), Value::Null);
}
