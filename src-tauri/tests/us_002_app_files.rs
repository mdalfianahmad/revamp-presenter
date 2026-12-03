//! The config and log commands are for the host window only (defence in depth behind
//! capabilities/host.json). Nothing here writes a file: only refusals and one read.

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

#[test]
fn the_audience_window_cannot_use_the_config_or_log_commands() {
    let app = started_app();
    let cases = [
        ("config_load", json!({})),
        ("config_save", json!({ "text": "{\"configVersion\":1}", "knownVersion": 1 })),
        ("log_append", json!({ "line": "x" })),
        ("log_open_folder", json!({})),
    ];
    for (cmd, body) in cases {
        let denied = invoke(&app, AUDIENCE_LABEL, cmd, body);
        assert!(denied.is_err(), "{cmd} must be refused for the audience window");
        assert!(denied.unwrap_err().to_string().contains("DENIED"), "{cmd}");
    }
}

#[test]
fn the_host_window_can_read_the_config_status() {
    let app = started_app();
    let status = invoke(&app, HOST_LABEL, "config_load", json!({})).expect("host may load");
    assert!(["missing", "text", "corrupt"].contains(&status["status"].as_str().unwrap()));
}
