//! US-044-AC2: the version the built app carries (Tauri's `package_info().version`, which the
//! About card and the updater read) is the one in package.json. tauri.conf.json names
//! package.json as its version, so there is no second copy to keep in step.

use std::path::Path;

fn package_json_version() -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../package.json");
    let text = std::fs::read_to_string(path).expect("package.json");
    let json: serde_json::Value = serde_json::from_str(&text).expect("package.json parses");
    json["version"].as_str().expect("package.json version").to_string()
}

#[test]
fn us_044_ac2_app_version_is_the_package_json_version() {
    // US-044-AC2
    let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
    let config: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("tauri.conf.json")).unwrap()).unwrap();
    assert_eq!(config["version"], "../package.json", "tauri.conf.json takes its version from package.json");
    assert_eq!(context.package_info().version.to_string(), package_json_version());
    assert_eq!(context.config().version.as_deref(), Some(package_json_version().as_str()));
}

/// The About card's version is what `update_info` answers the host page. This builds the app as
/// `run` does (`build_app` with the context Tauri generates from this crate's tauri.conf.json, on
/// the mock runtime), asks `update_info` over IPC as the host window, and checks the answer is
/// the package.json version read now. `tests/repo/us-044-version.test.ts` runs this test in a
/// temporary copy of the project whose package.json is bumped to a version that differs from
/// Cargo.toml's, and reads the printed line.
#[test]
fn us_044_ac2_the_about_card_version_from_update_info_is_the_package_json_version() {
    // US-044-AC2
    use presenter_core::windows::HOST_LABEL;
    use revamp_presenter_lib::build_app;
    use serde_json::{json, Value};
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, MockRuntime, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::Manager;

    let context: tauri::Context<MockRuntime> = tauri::generate_context!();
    let mut app = build_app(mock_builder()).build(context).expect("app builds");
    #[allow(deprecated)]
    app.run_iteration(|_, _| {});
    let host = app.get_webview_window(HOST_LABEL).expect("host window exists");
    let answer = get_ipc_response(
        &host,
        InvokeRequest {
            cmd: "update_info".into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: "tauri://localhost".parse().unwrap(),
            body: InvokeBody::Json(json!({})),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    )
    .expect("the host gets an answer")
    .deserialize::<Value>()
    .unwrap();
    let version = answer["version"].as_str().expect("update_info answers a version").to_string();
    println!("US-044-AC2 about-card-version={version}");
    assert_eq!(version, package_json_version());
}
