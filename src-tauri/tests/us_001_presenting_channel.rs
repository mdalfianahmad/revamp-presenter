//! Contract test for the Rust runtime dependencies `tauri` and `serde_json`
//! (docs/TARGETS.md): the presenting channel through Tauri IPC on the mock runtime.
//! Also US-001-AC3 at the native boundary: the audience window cannot change state.

use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
use revamp_presenter_lib::build_app;
use serde_json::{json, Value};
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::{App, Manager};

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

// US-001-AC3
#[test]
fn us_001_ac3_audience_window_cannot_publish_presenting_state() {
    let app = started_app();
    let live = json!({"audience": "live", "live": {"kind": "image", "payload": {}, "title": "T"}, "keyboard": "on"});
    invoke(&app, HOST_LABEL, "presenting_publish", json!({ "state": live })).expect("host may publish");

    let denied = invoke(&app, AUDIENCE_LABEL, "presenting_publish", json!({ "state": {"audience": "idle"} }));
    assert!(denied.is_err(), "audience publish must be refused");
    assert!(denied.unwrap_err().to_string().contains("PRESENTING-DENIED"));

    // Nothing changed: both windows still read the host's state, byte for byte.
    assert_eq!(invoke(&app, AUDIENCE_LABEL, "presenting_get", json!({})).unwrap(), live);
    assert_eq!(invoke(&app, HOST_LABEL, "presenting_get", json!({})).unwrap(), live);
}

#[test]
fn presenting_get_is_null_before_anything_is_published() {
    let app = started_app();
    assert_eq!(invoke(&app, AUDIENCE_LABEL, "presenting_get", json!({})).unwrap(), Value::Null);
}
