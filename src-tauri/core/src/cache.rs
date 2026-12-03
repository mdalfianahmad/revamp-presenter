//! Offline cache on disk (US-042, US-043). Pure: no network, no clock, no `tauri`.
//!
//! Layout under the cache folder:
//! - `pages/<sha256 of the whole URL>.json`: one record per page, keyed by URL (US-043-AC6). The
//!   record is JSON the page code writes (`url`, `fetchedAt`, `found`, `page`); it is stored and
//!   returned exactly as given (PRD "Text rule"). A record whose `url` is not the key is refused
//!   on write and ignored on read.
//! - `images/<sha256 of the URL without its query string>.img`: one file per image: the content
//!   type, a newline, then the bytes (brief: "hash of the URL without its query string").
//! - `state.json`: the "last prepared" record.
//!
//! Every write goes to `<name>.tmp`, is synced, then renamed over the old copy (US-042-AC3), so
//! a write that fails or is killed leaves the previous copy intact. A `.tmp` file is never read
//! and never counted.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const PAGES_DIR: &str = "pages";
pub const IMAGES_DIR: &str = "images";
pub const STATE_FILE: &str = "state.json";
const TEMP_SUFFIX: &str = ".tmp";

#[derive(Debug, PartialEq, Eq)]
pub enum CacheError {
    Io(String),
    /// The record is not a JSON object naming the URL it is stored under.
    Record(String),
}

impl std::fmt::Display for CacheError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            CacheError::Io(e) => write!(f, "CACHE-IO: {e}"),
            CacheError::Record(e) => write!(f, "CACHE-RECORD: {e}"),
        }
    }
}

fn io_err(e: io::Error) -> CacheError {
    CacheError::Io(e.to_string())
}

/// A point inside a write where a test can stop it, as if the app were killed there.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WriteStep {
    TempHalfWritten,
    TempWritten,
}

#[derive(Debug, PartialEq, Eq)]
pub struct StoredImage {
    pub content_type: String,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Stats {
    pub pages: u64,
    pub images: u64,
    /// Bytes of every completed cache file.
    pub bytes: u64,
}

// ---- SHA-256 (FIPS 180-4), for file names only ----

const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/// Lower-case hex SHA-256 of `data`.
pub fn sha256_hex(data: &[u8]) -> String {
    let mut h: [u32; 8] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    let mut msg = data.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&((data.len() as u64) * 8).to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 64];
        for (i, word) in chunk.chunks(4).enumerate() {
            w[i] = u32::from_be_bytes([word[0], word[1], word[2], word[3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ (!e & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        for (slot, v) in h.iter_mut().zip([a, b, c, d, e, f, g, hh]) {
            *slot = slot.wrapping_add(v);
        }
    }
    h.iter().map(|x| format!("{x:08x}")).collect()
}

/// `url` up to its first `?` or `#`.
pub fn without_query(url: &str) -> &str {
    match url.find(['?', '#']) {
        Some(i) => &url[..i],
        None => url,
    }
}

/// The page file for `url`, relative to the cache folder: keyed by the whole URL (US-043-AC6).
pub fn page_file_name(url: &str) -> String {
    format!("{PAGES_DIR}/{}.json", sha256_hex(url.as_bytes()))
}

/// The image file for `url`, relative to the cache folder: the hash of the URL without its query string.
pub fn image_file_name(url: &str) -> String {
    format!("{IMAGES_DIR}/{}.img", sha256_hex(without_query(url).as_bytes()))
}

type StepHook = Box<dyn Fn(WriteStep) -> io::Result<()> + Send + Sync>;

pub struct Cache {
    dir: PathBuf,
    lock: Mutex<()>,
    step_hook: Option<StepHook>,
}

impl Cache {
    pub fn new(dir: PathBuf) -> Self {
        Cache { dir, lock: Mutex::new(()), step_hook: None }
    }

    /// A cache whose writes call `hook` at each `WriteStep`; an `Err` stops the write there. Tests only.
    pub fn with_step_hook(dir: PathBuf, hook: impl Fn(WriteStep) -> io::Result<()> + Send + Sync + 'static) -> Self {
        Cache { dir, lock: Mutex::new(()), step_hook: Some(Box::new(hook)) }
    }

    pub fn dir(&self) -> &PathBuf {
        &self.dir
    }

    fn step(&self, at: WriteStep) -> io::Result<()> {
        match &self.step_hook {
            Some(hook) => hook(at),
            None => Ok(()),
        }
    }

    /// Temp file, sync, rename (US-042-AC3). On any failure the temp file is left behind (as a
    /// kill would leave it) and the previous copy is untouched.
    fn write_atomic(&self, relative: &str, bytes: &[u8]) -> Result<(), CacheError> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let target = self.dir.join(relative);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(io_err)?;
        }
        let tmp = PathBuf::from(format!("{}{TEMP_SUFFIX}", target.display()));
        let mut file = fs::File::create(&tmp).map_err(io_err)?;
        let half = bytes.len() / 2;
        file.write_all(&bytes[..half]).map_err(io_err)?;
        self.step(WriteStep::TempHalfWritten).map_err(io_err)?;
        file.write_all(&bytes[half..]).map_err(io_err)?;
        file.sync_all().map_err(io_err)?;
        drop(file);
        self.step(WriteStep::TempWritten).map_err(io_err)?;
        fs::rename(&tmp, &target).map_err(io_err)
    }

    fn read(&self, relative: &str) -> Result<Option<Vec<u8>>, CacheError> {
        match fs::read(self.dir.join(relative)) {
            Ok(b) => Ok(Some(b)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(io_err(e)),
        }
    }

    /// True when `record` is a JSON object whose `url` is `url`.
    fn record_names(record: &str, url: &str) -> bool {
        serde_json::from_str::<serde_json::Value>(record)
            .ok()
            .and_then(|v| v.get("url").and_then(|u| u.as_str()).map(|u| u == url))
            .unwrap_or(false)
    }

    pub fn put_page(&self, url: &str, record: &str) -> Result<(), CacheError> {
        if !Self::record_names(record, url) {
            return Err(CacheError::Record("the record is not a JSON object naming this URL".into()));
        }
        self.write_atomic(&page_file_name(url), record.as_bytes())
    }

    /// The stored record text; `None` when there is no copy, or the file is damaged or names another URL.
    pub fn get_page(&self, url: &str) -> Result<Option<String>, CacheError> {
        let Some(bytes) = self.read(&page_file_name(url))? else { return Ok(None) };
        Ok(String::from_utf8(bytes).ok().filter(|text| Self::record_names(text, url)))
    }

    pub fn put_image(&self, url: &str, content_type: &str, bytes: &[u8]) -> Result<(), CacheError> {
        if content_type.contains('\n') {
            return Err(CacheError::Record("the content type has a line break".into()));
        }
        let mut file = Vec::with_capacity(content_type.len() + 1 + bytes.len());
        file.extend_from_slice(content_type.as_bytes());
        file.push(b'\n');
        file.extend_from_slice(bytes);
        self.write_atomic(&image_file_name(url), &file)
    }

    pub fn get_image(&self, url: &str) -> Result<Option<StoredImage>, CacheError> {
        let Some(file) = self.read(&image_file_name(url))? else { return Ok(None) };
        let Some(cut) = file.iter().position(|&b| b == b'\n') else { return Ok(None) };
        let Ok(content_type) = String::from_utf8(file[..cut].to_vec()) else { return Ok(None) };
        Ok(Some(StoredImage { content_type, bytes: file[cut + 1..].to_vec() }))
    }

    /// The "last prepared" record (US-042-AC5), stored as given.
    pub fn put_state(&self, text: &str) -> Result<(), CacheError> {
        self.write_atomic(STATE_FILE, text.as_bytes())
    }

    pub fn get_state(&self) -> Result<Option<String>, CacheError> {
        Ok(self.read(STATE_FILE)?.and_then(|b| String::from_utf8(b).ok()))
    }

    /// Pages, images and bytes of the completed files (temporary files are not counted).
    pub fn stats(&self) -> Stats {
        let count = |sub: &str, ext: &str| -> (u64, u64) {
            let Ok(entries) = fs::read_dir(self.dir.join(sub)) else { return (0, 0) };
            entries
                .flatten()
                .filter(|e| e.file_name().to_string_lossy().ends_with(ext))
                .fold((0, 0), |(n, b), e| (n + 1, b + e.metadata().map(|m| m.len()).unwrap_or(0)))
        };
        let (pages, page_bytes) = count(PAGES_DIR, ".json");
        let (images, image_bytes) = count(IMAGES_DIR, ".img");
        Stats { pages, images, bytes: page_bytes + image_bytes }
    }

    /// Remove leftover temporary files (best effort), for example after a kill.
    pub fn sweep_temp(&self) {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        for sub in [PAGES_DIR, IMAGES_DIR, "."] {
            let Ok(entries) = fs::read_dir(Path::new(&self.dir).join(sub)) else { continue };
            for e in entries.flatten() {
                if e.file_name().to_string_lossy().ends_with(TEMP_SUFFIX) {
                    let _ = fs::remove_file(e.path());
                }
            }
        }
    }
}

/// The record `put_page` stores: `{"url", "fetchedAt", "body"}`. `body` is the page code's JSON.
pub fn page_record(url: &str, fetched_at: &str, body_json: &str) -> Result<String, CacheError> {
    let body: serde_json::Value = serde_json::from_str(body_json).map_err(|_| CacheError::Record("the body is not JSON".into()))?;
    Ok(serde_json::json!({ "url": url, "fetchedAt": fetched_at, "body": body }).to_string())
}

/// The "last prepared" record `put_state` stores: `{"preparedAt", "body"}`.
pub fn state_record(prepared_at: &str, body_json: &str) -> Result<String, CacheError> {
    let body: serde_json::Value = serde_json::from_str(body_json).map_err(|_| CacheError::Record("the body is not JSON".into()))?;
    Ok(serde_json::json!({ "preparedAt": prepared_at, "body": body }).to_string())
}
