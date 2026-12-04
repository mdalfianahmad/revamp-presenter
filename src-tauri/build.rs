fn main() {
    // App commands are declared here so each one gets a permission and must be granted
    // per window in `capabilities/`. Later sessions append their command names.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "presenting_get",
            "presenting_publish",
            "config_load",
            "config_save",
            "log_append",
            "log_open_folder",
            "monitors_list",
            "audience_apply",
            "page_fetch",
            "pdf_save",
            "pdf_read",
            "cache_page_get",
            "cache_page_put",
            "cache_image_get",
            "cache_image_fetch",
            "cache_stats",
            "cache_state_get",
            "cache_state_put",
            "open_external",
            "sunnah_open",
            "sunnah_set_bounds",
            "sunnah_set_visible",
            "sunnah_set_script",
            "sunnah_close",
            "screenshot_capture",
            "clipboard_write_png",
            "update_info",
            "update_feed",
            "update_install",
            "app_quit",
            "audience_wheel",
            "bundled_pdf_read",
            "qasidah_pdf_add",
            "qasidah_pdf_remove",
        ]),
    ))
    .expect("failed to run tauri-build");
}
