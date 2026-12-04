//! Commands for slide PDFs (US-016, US-017, US-018). Thin: the logic is in
//! `core::pdf_store`. Both commands are granted to the host window only (capabilities/host.json)
//! and refused here for any other window.
//!
//! `pdf_save` takes the file's bytes as the raw request body (no JSON number array) and the slot
//! and the file to keep in the `x-pdf-slot` and `x-pdf-keep` headers. It answers once the copy is
//! complete; the page records the slot only then (US-016-AC2). `pdf_read` answers raw bytes.
//! Session 20: `qasidah_pdf_add` and `qasidah_pdf_remove`, the same store for qasidahs added in the app.

use presenter_core::pdf_store::{iso_utc, PdfStore, PDF_DIR};
use presenter_core::windows::HOST_LABEL;
use serde_json::{json, Value};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Manager, Runtime, State, Webview};

fn host_only<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    if webview.label() == HOST_LABEL && webview.window().label() == HOST_LABEL {
        Ok(())
    } else {
        Err("DENIED: only the host window may use this command".into())
    }
}

/// The copies live in `<app data>/pdfs`.
pub fn register<R: Runtime>(app: &tauri::App<R>) -> Result<(), Box<dyn std::error::Error>> {
    app.manage(PdfStore::new(app.path().app_data_dir()?.join(PDF_DIR)));
    Ok(())
}

fn header<'a>(request: &'a Request<'_>, name: &str) -> &'a str {
    request.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or("")
}

#[tauri::command]
pub fn pdf_save<R: Runtime>(webview: Webview<R>, store: State<'_, PdfStore>, request: Request<'_>) -> Result<Value, String> {
    host_only(&webview)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("PDF-SAVE: the file must be sent as raw bytes".into());
    };
    let slot = header(&request, "x-pdf-slot");
    let keep = Some(header(&request, "x-pdf-keep")).filter(|k| !k.is_empty());
    let file = store.save(slot, bytes, keep).map_err(|e| e.to_string())?;
    // The command layer is the clock boundary for the native side.
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    Ok(json!({ "file": file, "picked": iso_utc(now) }))
}

#[tauri::command]
pub fn pdf_read<R: Runtime>(webview: Webview<R>, store: State<'_, PdfStore>, file: String) -> Result<Response, String> {
    host_only(&webview)?;
    store.read(&file).map(Response::new).map_err(|e| e.to_string())
}

/// Session 20 (Alfian's request, 5 December 2026): copy a PDF for a qasidah added in the app. Raw
/// request body, as `pdf_save`; answers once the copy is complete, and the page records the
/// qasidah only then (the US-016-AC2 rule).
#[tauri::command]
pub fn qasidah_pdf_add<R: Runtime>(webview: Webview<R>, store: State<'_, PdfStore>, request: Request<'_>) -> Result<Value, String> {
    host_only(&webview)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("PDF-SAVE: the file must be sent as raw bytes".into());
    };
    // The files the app's records name (comma separated), never reused even when one is missing.
    let taken: Vec<&str> = header(&request, "x-qasidah-taken").split(',').filter(|n| !n.is_empty()).collect();
    let file = store.save_added_avoiding(bytes, &taken).map_err(|e| e.to_string())?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    Ok(json!({ "file": file, "picked": iso_utc(now) }))
}

/// Session 20: delete an added qasidah's copy (only `qasidah-<n>.pdf` names).
#[tauri::command]
pub fn qasidah_pdf_remove<R: Runtime>(webview: Webview<R>, store: State<'_, PdfStore>, file: String) -> Result<(), String> {
    host_only(&webview)?;
    store.remove_added(&file).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    // Refusals only: nothing here writes a file into the real app-data folder. The copy itself
    // is tested in `core::pdf_store`.
    use crate::build_app;
    use presenter_core::windows::{AUDIENCE_LABEL, HOST_LABEL};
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

    fn invoke(app: &App<tauri::test::MockRuntime>, label: &str, cmd: &str, body: InvokeBody, slot: &str) -> Result<Value, Value> {
        let webview = app.get_webview_window(label).expect("window exists");
        let mut headers = tauri::http::HeaderMap::new();
        headers.insert("x-pdf-slot", slot.parse().unwrap());
        get_ipc_response(
            &webview,
            InvokeRequest {
                cmd: cmd.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body,
                headers,
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|r| r.deserialize::<Value>().unwrap_or(Value::Null))
    }

    #[test]
    fn us_016_ac2_the_audience_window_cannot_save_or_read_a_pdf() {
        // US-016-AC2
        let app = started_app();
        let save = invoke(&app, AUDIENCE_LABEL, "pdf_save", InvokeBody::Raw(b"%PDF-1.4".to_vec()), "remind");
        assert!(save.unwrap_err().to_string().contains("DENIED"));
        let read = invoke(&app, AUDIENCE_LABEL, "pdf_read", InvokeBody::Json(json!({ "file": "remind-1.pdf" })), "");
        assert!(read.unwrap_err().to_string().contains("DENIED"));
    }

    #[test]
    fn us_016_ac3_the_host_sending_bytes_that_are_not_a_pdf_gets_pdf_invalid() {
        // US-016-AC3
        let app = started_app();
        let refused = invoke(&app, HOST_LABEL, "pdf_save", InvokeBody::Raw(b"GIF89a".to_vec()), "remind");
        assert!(refused.unwrap_err().to_string().contains("PDF-INVALID"));
    }

    #[test]
    fn us_016_ac2_copies_go_to_the_pdfs_folder_under_app_data() {
        // US-016-AC2
        let app = started_app();
        let store = app.state::<presenter_core::pdf_store::PdfStore>();
        assert_eq!(store.dir(), &app.path().app_data_dir().unwrap().join("pdfs"));
    }

    #[test]
    fn us_018_ac2_reading_a_name_the_store_did_not_make_is_refused() {
        // US-018-AC2
        let app = started_app();
        let refused = invoke(&app, HOST_LABEL, "pdf_read", InvokeBody::Json(json!({ "file": "../config.json" })), "");
        assert!(refused.unwrap_err().to_string().contains("PDF-MISSING"));
    }

    // No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF
    #[test]
    fn s20_the_audience_window_cannot_add_or_remove_a_qasidah_pdf() {
        let app = started_app();
        let add = invoke(&app, AUDIENCE_LABEL, "qasidah_pdf_add", InvokeBody::Raw(b"%PDF-1.4".to_vec()), "");
        assert!(add.unwrap_err().to_string().contains("DENIED"));
        let remove = invoke(&app, AUDIENCE_LABEL, "qasidah_pdf_remove", InvokeBody::Json(json!({ "file": "qasidah-1.pdf" })), "");
        assert!(remove.unwrap_err().to_string().contains("DENIED"));
    }

    // No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF (US-016-AC3)
    #[test]
    fn s20_the_host_adding_bytes_that_are_not_a_pdf_gets_pdf_invalid() {
        // US-016-AC3
        let app = started_app();
        let refused = invoke(&app, HOST_LABEL, "qasidah_pdf_add", InvokeBody::Raw(b"GIF89a".to_vec()), "");
        assert!(refused.unwrap_err().to_string().contains("PDF-INVALID"));
        let json_body = invoke(&app, HOST_LABEL, "qasidah_pdf_add", InvokeBody::Json(json!({ "bytes": [37, 80, 68, 70, 45] })), "");
        assert!(json_body.unwrap_err().to_string().contains("PDF-SAVE"));
    }

    // No PRD criterion: Alfian's request, 5 December 2026: remove an added qasidah
    #[test]
    fn s20_removing_a_name_that_is_not_an_added_qasidah_is_refused() {
        let app = started_app();
        for bad in ["remind-1.pdf", "../config.json", "config.json", "qasidah-1.pdf/../../x", "/etc/passwd", ""] {
            let refused = invoke(&app, HOST_LABEL, "qasidah_pdf_remove", InvokeBody::Json(json!({ "file": bad })), "");
            assert!(refused.unwrap_err().to_string().contains("PDF-MISSING: not a stored PDF name"), "{bad}");
        }
    }
}
