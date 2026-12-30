//! Session 17 (Alfian's request, 4 December 2026): the PDFs bundled with the app (the Qasidah
//! view's, and since 30 December 2026 the Hadrah's), shipped in the installer's resources (`tauri.conf.json` `bundle.resources`, same path as
//! `PACKAGED_PDFS` in `src/pdf/packaged.ts`). One host-only command answers its exact bytes;
//! it takes a source identifier, not a path, so no other file can be read through it. Read only.
//!
//! OS-specific: none (Tauri resolves the resource folder per platform).

use presenter_core::windows::HOST_LABEL;
use std::path::{Path, PathBuf};
use tauri::ipc::Response;
use tauri::{Manager, Runtime, Webview};

/// The bundled PDFs, by source identifier, as resource paths. Must match `src/pdf/packaged.ts`
/// and the `bundle.resources` entry in `tauri.conf.json` (checked by `tests/repo/us-058-hadrah-bundle.test.ts`).
pub const BUNDLED_PDFS: [(&str, &str); 2] = [
    ("qasidah", "assets/qasidah/Mawlid_Recharge_Revamp_MASTER_updated_05.06.26.pdf"),
    ("hadrah-basaudan", "assets/hadrah/Hadrah_Basaudan.pdf"),
];

/// The resource path of a bundled source, or None for any other name.
pub fn resource_path(source: &str) -> Option<&'static str> {
    BUNDLED_PDFS.iter().find(|(s, _)| *s == source).map(|(_, p)| *p)
}

/// Read a bundled source's bytes from the folder that holds the resources.
pub fn read_from(resource_dir: &Path, source: &str) -> Result<Vec<u8>, String> {
    let path = resource_path(source).ok_or_else(|| format!("BUNDLE-MISSING: no bundled PDF named {source:?}"))?;
    std::fs::read(resource_dir.join(path)).map_err(|e| format!("BUNDLE-MISSING: {}", e.kind()))
}

fn resource_dir<R: Runtime>(webview: &Webview<R>) -> Result<PathBuf, String> {
    webview.app_handle().path().resource_dir().map_err(|e| format!("BUNDLE-MISSING: {e}"))
}

#[tauri::command]
pub fn bundled_pdf_read<R: Runtime>(webview: Webview<R>, source: String) -> Result<Response, String> {
    if webview.label() != HOST_LABEL || webview.window().label() != HOST_LABEL {
        return Err("DENIED: only the host window may use this command".into());
    }
    read_from(&resource_dir(&webview)?, &source).map(Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::build_app;
    use presenter_core::windows::AUDIENCE_LABEL;
    use serde_json::{json, Value};
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::App;

    fn started_app() -> App<tauri::test::MockRuntime> {
        let mut app = build_app(mock_builder()).build(mock_context(noop_assets())).expect("app builds");
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        app
    }

    fn invoke(app: &App<tauri::test::MockRuntime>, label: &str, source: &str) -> Result<Value, Value> {
        let webview = app.get_webview_window(label).expect("window exists");
        get_ipc_response(
            &webview,
            InvokeRequest {
                cmd: "bundled_pdf_read".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: InvokeBody::Json(json!({ "source": source })),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|r| r.deserialize::<Value>().unwrap_or(Value::Null))
    }

    fn repo() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
    }

    // No PRD criterion: Alfian's request, 4 December 2026 — Qasidah
    #[test]
    fn s17_qasidah_the_audience_window_cannot_read_the_bundled_pdf() {
        let app = started_app();
        let refused = invoke(&app, AUDIENCE_LABEL, "qasidah").unwrap_err();
        assert!(refused.to_string().contains("DENIED"), "{refused}");
    }

    // No PRD criterion: Alfian's request, 4 December 2026 — Qasidah
    #[test]
    fn s17_qasidah_a_name_that_is_not_a_bundled_source_is_refused_even_for_the_host() {
        // Refused by the name lookup itself (this message), never by a missing file.
        const REFUSED: &str = "BUNDLE-MISSING: no bundled PDF named";
        let app = started_app();
        for name in ["../config.json", "assets/qasidah/Mawlid_Recharge_Revamp_MASTER_updated_05.06.26.pdf", "remind", ""] {
            let refused = invoke(&app, HOST_LABEL, name).unwrap_err();
            assert!(refused.to_string().contains("BUNDLE-MISSING"), "{name}: {refused}");
            assert!(refused.to_string().contains(REFUSED), "{name}: {refused}");
        }
        assert_eq!(read_from(&repo(), "../PRD.md").unwrap_err().split(':').next(), Some("BUNDLE-MISSING"));

        // Review of PR #19 (S18): every name below is a real, readable file under (or next to) the
        // resource folder, so only the lookup can refuse it.
        let tmp = std::env::temp_dir().join(format!("s17-bundled-pdf-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let resources = tmp.join("resources");
        let pdf_rel = resource_path("qasidah").unwrap();
        std::fs::create_dir_all(resources.join(pdf_rel).parent().unwrap()).unwrap();
        std::fs::write(resources.join(pdf_rel), b"%PDF-bundled").unwrap();
        std::fs::write(resources.join("secret.pdf"), b"%PDF-secret").unwrap();
        std::fs::write(resources.join("remind"), b"%PDF-remind").unwrap();
        std::fs::write(tmp.join("outside.pdf"), b"%PDF-outside").unwrap();
        let absolute = resources.join("secret.pdf").to_string_lossy().into_owned();
        for name in ["secret.pdf", "./secret.pdf", "../outside.pdf", "assets/../secret.pdf", pdf_rel, "remind", absolute.as_str()] {
            assert!(std::fs::metadata(resources.join(name)).is_ok(), "{name} names a real file");
            let refused = read_from(&resources, name).unwrap_err();
            assert!(refused.starts_with(REFUSED), "{name}: {refused}");
        }
        // The one bundled source still reads its file there.
        assert_eq!(read_from(&resources, "qasidah").unwrap(), b"%PDF-bundled");
        std::fs::remove_dir_all(&tmp).unwrap();
    }

    // No PRD criterion: Alfian's request, 4 December 2026 — Qasidah
    #[test]
    fn s17_qasidah_the_bundled_source_reads_the_exact_bytes_of_the_pdf_from_the_resource_folder() {
        // The repository root holds the file at the same relative path as the installer's resources.
        let bytes = read_from(&repo(), "qasidah").expect("reads the PDF");
        let direct = std::fs::read(repo().join(resource_path("qasidah").unwrap())).unwrap();
        assert_eq!(bytes.len(), 9_254_678);
        assert_eq!(bytes, direct);
        assert!(bytes.starts_with(b"%PDF-"));
    }

    // US-058-AC3
    #[test]
    fn us_058_ac3_the_host_reads_the_exact_bytes_of_the_packed_hadrah_pdf() {
        let bytes = read_from(&repo(), "hadrah-basaudan").expect("reads the PDF");
        assert_eq!(bytes.len(), 2_176_774);
        assert!(bytes.starts_with(b"%PDF-"));
    }
}
