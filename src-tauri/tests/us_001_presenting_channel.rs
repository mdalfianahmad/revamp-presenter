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

// S33-lag (owner report, 24 December 2026: a 438-page PDF): a page turn is published as a step that
// names the pages it keeps. The audience window is sent the step only; the state read back is whole.
#[test]
fn s33_a_page_step_of_a_438_page_pdf_sends_no_pages_and_both_windows_read_the_whole_state() {
    use tauri::Listener;
    let app = started_app();
    let pages: Vec<String> = (0..438).map(|i| format!("data:image/jpeg;base64,{}", format!("{i:04}").repeat(1000))).collect();
    let state = |page: usize| json!({"audience": "live", "live": {"kind": "pdf", "payload": {"slot": "remind", "pageCount": 438, "page": page, "pages": pages}, "title": "P"}, "keyboard": "on"});
    let step = |page: usize| json!({"audience": "live", "live": {"kind": "pdf", "payload": {"slot": "remind", "pageCount": 438, "page": page}, "title": "P"}, "keyboard": "on"});
    let (tx, rx) = std::sync::mpsc::channel();
    app.get_webview_window(AUDIENCE_LABEL).unwrap().listen(revamp_presenter_lib::PRESENTING_EVENT, move |e| tx.send(e.payload().to_string()).unwrap());

    // Nothing to take the pages from: refused, nothing changed.
    let refused = invoke(&app, HOST_LABEL, "presenting_publish", json!({"state": step(2), "kept": ["pages"]}));
    assert!(refused.unwrap_err().to_string().contains("PRESENTING-BASE"));
    assert_eq!(invoke(&app, HOST_LABEL, "presenting_get", json!({})).unwrap(), Value::Null);

    invoke(&app, HOST_LABEL, "presenting_publish", json!({"state": state(1)})).unwrap();
    assert_eq!(serde_json::from_str::<Value>(&rx.try_recv().unwrap()).unwrap(), state(1));
    for page in 2..=5 {
        invoke(&app, HOST_LABEL, "presenting_publish", json!({"state": step(page), "kept": ["pages"]})).unwrap();
        let event = rx.try_recv().unwrap();
        assert!(event.len() < 512, "a page turn is {} bytes", event.len());
        assert_eq!(serde_json::from_str::<Value>(&event).unwrap(), json!({"state": step(page), "kept": ["pages"]}));
        assert_eq!(invoke(&app, AUDIENCE_LABEL, "presenting_get", json!({})).unwrap(), state(page));
    }
    assert!(invoke(&app, AUDIENCE_LABEL, "presenting_publish", json!({"state": step(9), "kept": ["pages"]})).unwrap_err().to_string().contains("PRESENTING-DENIED"));
}
