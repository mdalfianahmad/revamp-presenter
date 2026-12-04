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
