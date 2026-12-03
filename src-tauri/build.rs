fn main() {
    // App commands are declared here so each one gets a permission and must be granted
    // per window in `capabilities/`. Later sessions append their command names.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&["presenting_get", "presenting_publish"]),
    ))
    .expect("failed to run tauri-build");
}
