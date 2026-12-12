//! Where the tablet page's files come from: a folder on disk (the fixture program and tests) or
//! the app's embedded bundle (the app, `src-tauri/src/remote.rs`). The server asks for a file by
//! its path in the bundle (`remote.html`, `assets/<name>`), already checked by the router.

use std::path::PathBuf;

/// One file of the bundle: its exact bytes and media type.
pub struct BundleFile {
    pub bytes: Vec<u8>,
    pub mime: String,
}

pub trait BundleSource: Send + Sync {
    /// The file at `path` (no leading slash), or None. Never a different file in its place.
    fn file(&self, path: &str) -> Option<BundleFile>;
}

/// The bundle as a folder on disk (`dist/` in the fixture program).
pub struct DirBundle {
    root: PathBuf,
}

impl DirBundle {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        DirBundle { root: root.into() }
    }
}

impl BundleSource for DirBundle {
    fn file(&self, path: &str) -> Option<BundleFile> {
        if !is_relative_bundle_path(path) {
            return None;
        }
        let full = self.root.join(path);
        if !full.is_file() {
            return None;
        }
        let bytes = std::fs::read(&full).ok()?;
        Some(BundleFile { bytes, mime: mime_for(path).to_string() })
    }
}

/// Media type by file extension, for the files a Vite bundle holds.
pub fn mime_for(path: &str) -> &'static str {
    let ext = path.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json",
        "txt" => "text/plain; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        _ => "application/octet-stream",
    }
}

/// A path inside the bundle: relative, `/`-separated, no empty, `.` or `..` segment, no
/// backslash and no drive or scheme colon. Anything else names no bundle file.
pub fn is_relative_bundle_path(path: &str) -> bool {
    !path.is_empty()
        && !path.starts_with('/')
        && !path.contains('\\')
        && !path.contains(':')
        && !path.contains('\0')
        && path.split('/').all(|seg| !seg.is_empty() && seg != "." && seg != "..")
}
