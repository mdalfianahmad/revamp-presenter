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
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock, Weak};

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
    /// Shared by every `Cache` on the same folder in this process (`folder_lock`).
    lock: Arc<Mutex<()>>,
    step_hook: Option<StepHook>,
}

/// One lock per cache folder for the whole process (S32): the app's cache and the tablet server's
/// image fetcher each hold a `Cache` on the same folder, and a sweep or write by one must wait for
/// a write by the other (otherwise a sweep can remove the other's temp file mid-write, or two
/// writes of one image share one temp file).
fn folder_lock(dir: &Path) -> Arc<Mutex<()>> {
    static LOCKS: OnceLock<Mutex<HashMap<PathBuf, Weak<Mutex<()>>>>> = OnceLock::new();
    let mut locks = LOCKS.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner());
    if let Some(lock) = locks.get(dir).and_then(Weak::upgrade) {
        return lock;
    }
    locks.retain(|_, w| w.strong_count() > 0);
    let lock = Arc::new(Mutex::new(()));
    locks.insert(dir.to_path_buf(), Arc::downgrade(&lock));
    lock
}

impl Cache {
    pub fn new(dir: PathBuf) -> Self {
        Cache { lock: folder_lock(&dir), dir, step_hook: None }
    }

    /// A cache whose writes call `hook` at each `WriteStep`; an `Err` stops the write there. Tests only.
    pub fn with_step_hook(dir: PathBuf, hook: impl Fn(WriteStep) -> io::Result<()> + Send + Sync + 'static) -> Self {
        Cache { lock: folder_lock(&dir), dir, step_hook: Some(Box::new(hook)) }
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

// Tests on the real file system (US-042-AC3, US-043-AC6, the image naming rule).
#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("revamp-cache-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn files_under(dir: &Path) -> Vec<String> {
        let mut out = Vec::new();
        fn walk(base: &Path, dir: &Path, out: &mut Vec<String>) {
            let Ok(entries) = fs::read_dir(dir) else { return };
            for e in entries.flatten() {
                let p = e.path();
                if p.is_dir() {
                    walk(base, &p, out);
                } else {
                    out.push(p.strip_prefix(base).unwrap().to_string_lossy().replace('\\', "/"));
                }
            }
        }
        walk(dir, dir, &mut out);
        out.sort();
        out
    }

    fn record(url: &str, tag: &str) -> String {
        format!(r#"{{"url":"{url}","fetchedAt":"2026-12-03T10:00:00.000Z","found":"slides","page":{{"title":"{tag}","html":"<p>{tag}</p>","images":[]}}}}"#)
    }

    const URL_A: &str = "https://www.example.test/a";
    const URL_B: &str = "https://www.example.test/b";
    const IMG: &str = "https://images.example.test/content/v1/x/Slide1.PNG";

    #[test]
    fn us_042_ac3_sha256_matches_the_published_test_vectors() {
        // US-042-AC3 (the file names are SHA-256 hashes)
        assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(
            sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
        assert_eq!(sha256_hex(&vec![b'a'; 1_000_000]), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
    }

    #[test]
    fn us_042_ac1_an_image_file_is_named_by_the_hash_of_its_url_without_the_query_string() {
        // US-042-AC1 (fork decided in the brief: hash of the URL without its query string)
        let plain = "https://images.example.test/content/v1/x/Slide1.PNG";
        assert_eq!(without_query(&format!("{plain}?format=1500w")), plain);
        assert_eq!(without_query(&format!("{plain}#top")), plain);
        assert_eq!(without_query(plain), plain);
        assert_eq!(image_file_name(&format!("{plain}?format=1500w")), format!("images/{}.img", sha256_hex(plain.as_bytes())));
        assert_eq!(image_file_name(plain), image_file_name(&format!("{plain}?format=300w")));
        assert_ne!(image_file_name(plain), image_file_name("https://images.example.test/content/v1/x/Slide2.PNG"));
    }

    #[test]
    fn us_043_ac6_a_page_file_is_named_by_the_hash_of_its_whole_url() {
        // US-043-AC6
        assert_eq!(page_file_name(URL_A), format!("pages/{}.json", sha256_hex(URL_A.as_bytes())));
        assert_ne!(page_file_name(URL_A), page_file_name(&format!("{URL_A}?x=1")));
    }

    #[test]
    fn us_043_ac6_pages_are_keyed_by_url_and_another_url_finds_nothing() {
        // US-043-AC6
        let dir = temp_dir("keyed");
        let cache = Cache::new(dir.clone());
        cache.put_page(URL_A, &record(URL_A, "A")).unwrap();
        cache.put_page(URL_B, &record(URL_B, "B")).unwrap();
        assert_eq!(cache.get_page(URL_A).unwrap().unwrap(), record(URL_A, "A"));
        assert_eq!(cache.get_page(URL_B).unwrap().unwrap(), record(URL_B, "B"));
        assert_eq!(cache.get_page("https://www.example.test/c").unwrap(), None);
        // The same address with a query is another key.
        assert_eq!(cache.get_page(&format!("{URL_A}?x=1")).unwrap(), None);
        assert_eq!(cache.stats().pages, 2);
    }

    #[test]
    fn us_043_ac6_a_record_for_another_url_is_refused_and_nothing_is_written() {
        // US-043-AC6
        let dir = temp_dir("mismatch");
        let cache = Cache::new(dir.clone());
        let e = cache.put_page(URL_A, &record(URL_B, "B")).unwrap_err();
        assert!(matches!(e, CacheError::Record(_)), "{e:?}");
        let e = cache.put_page(URL_A, "not json").unwrap_err();
        assert!(matches!(e, CacheError::Record(_)), "{e:?}");
        assert!(files_under(&dir).is_empty(), "{:?}", files_under(&dir));
    }

    #[test]
    fn us_043_ac6_a_damaged_or_foreign_file_at_a_page_path_reads_as_no_copy() {
        // US-043-AC6: a file whose record names another URL is never served for this one.
        let dir = temp_dir("damaged");
        let cache = Cache::new(dir.clone());
        fs::create_dir_all(dir.join("pages")).unwrap();
        fs::write(dir.join(page_file_name(URL_A)), "{ not json").unwrap();
        assert_eq!(cache.get_page(URL_A).unwrap(), None);
        fs::write(dir.join(page_file_name(URL_A)), record(URL_B, "B")).unwrap();
        assert_eq!(cache.get_page(URL_A).unwrap(), None);
    }

    fn kill_at(step: WriteStep) -> (Arc<Mutex<Vec<WriteStep>>>, impl Fn(WriteStep) -> io::Result<()> + Send + Sync + 'static) {
        let reached = Arc::new(Mutex::new(Vec::new()));
        let log = reached.clone();
        (reached, move |at| {
            log.lock().unwrap().push(at);
            if at == step { Err(io::Error::other("killed")) } else { Ok(()) }
        })
    }

    fn page_killed_keeps_previous(step: WriteStep, name: &str) {
        let dir = temp_dir(name);
        Cache::new(dir.clone()).put_page(URL_A, &record(URL_A, "old")).unwrap();
        let (reached, hook) = kill_at(step);
        let cache = Cache::with_step_hook(dir.clone(), hook);
        assert!(cache.put_page(URL_A, &record(URL_A, "new")).is_err());
        assert!(reached.lock().unwrap().contains(&step));
        // A fresh cache (a restart) still serves the previous copy, byte for byte.
        let after = Cache::new(dir.clone());
        assert_eq!(after.get_page(URL_A).unwrap().unwrap(), record(URL_A, "old"));
        assert_eq!(after.stats().pages, 1, "a leftover temporary file is not a page");
        // Sweeping removes the leftover; the copy is still there.
        after.sweep_temp();
        assert!(files_under(&dir).iter().all(|f| !f.ends_with(".tmp")), "{:?}", files_under(&dir));
        assert_eq!(after.get_page(URL_A).unwrap().unwrap(), record(URL_A, "old"));
    }

    #[test]
    fn us_042_ac3_a_page_write_killed_halfway_leaves_the_previous_copy() {
        // US-042-AC3
        page_killed_keeps_previous(WriteStep::TempHalfWritten, "page-half");
    }

    #[test]
    fn us_042_ac3_a_page_write_killed_before_the_rename_leaves_the_previous_copy() {
        // US-042-AC3
        page_killed_keeps_previous(WriteStep::TempWritten, "page-rename");
    }

    fn image_killed_keeps_previous(step: WriteStep, name: &str) {
        let dir = temp_dir(name);
        let old: Vec<u8> = (0..=255u8).chain(b"\n\n".iter().copied()).collect();
        Cache::new(dir.clone()).put_image(IMG, "image/png", &old).unwrap();
        let (reached, hook) = kill_at(step);
        let cache = Cache::with_step_hook(dir.clone(), hook);
        assert!(cache.put_image(IMG, "image/jpeg", b"new bytes new bytes").is_err());
        assert!(reached.lock().unwrap().contains(&step));
        let after = Cache::new(dir.clone());
        assert_eq!(after.get_image(IMG).unwrap(), Some(StoredImage { content_type: "image/png".into(), bytes: old }));
        assert_eq!(after.stats().images, 1);
    }

    #[test]
    fn us_042_ac3_an_image_write_killed_halfway_leaves_the_previous_copy() {
        // US-042-AC3
        image_killed_keeps_previous(WriteStep::TempHalfWritten, "img-half");
    }

    #[test]
    fn us_042_ac3_an_image_write_killed_before_the_rename_leaves_the_previous_copy() {
        // US-042-AC3
        image_killed_keeps_previous(WriteStep::TempWritten, "img-rename");
    }

    // US-042-AC3 (S32, CI run 50071996695): the tablet server's image fetcher and the app each hold
    // a `Cache` on the same folder; the app's start sweeps leftover temp files. A sweep by one
    // must never remove the temp file of a write the other has in progress.
    #[test]
    fn us_042_ac3_two_caches_on_one_folder_share_one_lock_so_a_sweep_never_removes_a_write_in_progress() {
        let dir = temp_dir("shared-lock");
        let (at_rename, reached) = std::sync::mpsc::channel::<()>();
        let at_rename = Mutex::new(at_rename);
        let writer = Arc::new(Cache::with_step_hook(dir.clone(), move |step| {
            if step == WriteStep::TempWritten {
                let _ = at_rename.lock().unwrap().send(());
                std::thread::sleep(std::time::Duration::from_millis(300));
            }
            Ok(())
        }));
        let w = writer.clone();
        let put = std::thread::spawn(move || w.put_image(IMG, "image/png", b"new bytes"));
        reached.recv().unwrap();
        let other = Cache::new(dir.clone());
        other.sweep_temp();
        assert!(put.join().unwrap().is_ok(), "the write in progress completed");
        assert_eq!(other.get_image(IMG).unwrap(), Some(StoredImage { content_type: "image/png".into(), bytes: b"new bytes".to_vec() }));
    }

    #[test]
    fn us_042_ac3_a_failed_first_write_leaves_no_copy_at_all() {
        // US-042-AC3: nothing there before, nothing readable after a killed write.
        let dir = temp_dir("first");
        let (_, hook) = kill_at(WriteStep::TempWritten);
        let cache = Cache::with_step_hook(dir.clone(), hook);
        assert!(cache.put_page(URL_A, &record(URL_A, "x")).is_err());
        assert!(cache.put_image(IMG, "image/png", b"x").is_err());
        assert_eq!(cache.get_page(URL_A).unwrap(), None);
        assert_eq!(cache.get_image(IMG).unwrap(), None);
        assert_eq!(cache.stats(), Default::default());
    }

    #[test]
    fn us_042_ac3_a_completed_write_replaces_the_copy_and_leaves_no_temporary_file() {
        // US-042-AC3
        let dir = temp_dir("complete");
        let cache = Cache::new(dir.clone());
        cache.put_page(URL_A, &record(URL_A, "old")).unwrap();
        cache.put_page(URL_A, &record(URL_A, "new")).unwrap();
        assert_eq!(cache.get_page(URL_A).unwrap().unwrap(), record(URL_A, "new"));
        assert_eq!(files_under(&dir), vec![page_file_name(URL_A)]);
    }

    #[test]
    fn us_042_ac1_images_round_trip_byte_for_byte_with_their_content_type() {
        // US-042-AC1
        let dir = temp_dir("image");
        let cache = Cache::new(dir.clone());
        let bytes: Vec<u8> = (0..=255u8).cycle().take(5000).collect();
        cache.put_image(IMG, "image/jpeg", &bytes).unwrap();
        let got = cache.get_image(IMG).unwrap().unwrap();
        assert_eq!(got.content_type, "image/jpeg");
        assert_eq!(got.bytes, bytes);
        // Another query string on the same image is the same copy (the decided naming).
        assert_eq!(cache.get_image(&format!("{IMG}?format=500w")).unwrap().unwrap().bytes, bytes);
        assert_eq!(cache.get_image("https://images.example.test/content/v1/x/Other.PNG").unwrap(), None);
        assert_eq!(files_under(&dir), vec![image_file_name(IMG)]);
    }

    #[test]
    fn us_042_ac5_stats_count_pages_images_and_bytes_and_skip_temporary_files() {
        // US-042-AC5
        let dir = temp_dir("stats");
        let cache = Cache::new(dir.clone());
        assert_eq!(cache.stats(), Default::default());
        let page = record(URL_A, "A");
        cache.put_page(URL_A, &page).unwrap();
        cache.put_image(IMG, "image/png", &[1, 2, 3]).unwrap();
        fs::write(dir.join("pages").join("leftover.json.tmp"), vec![0u8; 999]).unwrap();
        let s = cache.stats();
        assert_eq!((s.pages, s.images), (1, 1));
        let image_len = fs::metadata(dir.join(image_file_name(IMG))).unwrap().len();
        assert_eq!(s.bytes, page.len() as u64 + image_len);
    }

    #[test]
    fn us_042_ac5_the_last_prepared_record_is_kept_and_a_killed_write_keeps_the_previous_one() {
        // US-042-AC5, US-042-AC3
        let dir = temp_dir("state");
        let cache = Cache::new(dir.clone());
        assert_eq!(cache.get_state().unwrap(), None);
        cache.put_state(r#"{"at":"2026-12-03T10:00:00.000Z"}"#).unwrap();
        assert_eq!(cache.get_state().unwrap().unwrap(), r#"{"at":"2026-12-03T10:00:00.000Z"}"#);
        let (_, hook) = kill_at(WriteStep::TempWritten);
        assert!(Cache::with_step_hook(dir.clone(), hook).put_state("{\"at\":\"later\"}").is_err());
        assert_eq!(Cache::new(dir).get_state().unwrap().unwrap(), r#"{"at":"2026-12-03T10:00:00.000Z"}"#);
    }

    #[test]
    fn us_043_ac1_the_stored_text_comes_back_exactly_as_stored() {
        // US-043-AC1 / PRD Text rule: Arabic and markup are not trimmed or changed.
        let dir = temp_dir("exact");
        let cache = Cache::new(dir);
        let html = "<p dir=\"rtl\">  بِسْمِ ٱللَّهِ  </p>\n\t<p>&amp; ”quoted”</p>";
        let rec = format!(r#"{{"url":"{URL_A}","page":{{"html":{}}}}}"#, serde_json_string(html));
        cache.put_page(URL_A, &rec).unwrap();
        assert_eq!(cache.get_page(URL_A).unwrap().unwrap(), rec);
    }

    fn serde_json_string(s: &str) -> String {
        serde_json::to_string(s).unwrap()
    }

    #[test]
    fn us_043_ac3_a_stored_page_record_carries_the_url_the_fetch_date_and_the_body_unchanged() {
        // US-043-AC3: "Saved copy from date" reads the stored fetch date; the body is not rewritten.
        let html = "<p dir=\"rtl\">  بِسْمِ ٱللَّهِ  </p>\n";
        let body = format!(r#"{{"found":"text","page":{{"title":"T","html":{},"images":[]}}}}"#, serde_json_string(html));
        let record = page_record(URL_A, "2026-12-03T10:00:00.000Z", &body).unwrap();
        let v: serde_json::Value = serde_json::from_str(&record).unwrap();
        assert_eq!(v["url"], URL_A);
        assert_eq!(v["fetchedAt"], "2026-12-03T10:00:00.000Z");
        assert_eq!(v["body"]["page"]["html"], html);
        // It is a valid page record for the same URL, and a body that is not JSON is refused.
        let dir = temp_dir("record");
        let cache = Cache::new(dir);
        cache.put_page(URL_A, &record).unwrap();
        assert!(matches!(page_record(URL_A, "2026-12-03T10:00:00.000Z", "{ nope"), Err(CacheError::Record(_))));
        let state = state_record("2026-12-03T10:00:00.000Z", r#"{"pages":2}"#).unwrap();
        let s: serde_json::Value = serde_json::from_str(&state).unwrap();
        assert_eq!((s["preparedAt"].as_str(), s["body"]["pages"].as_u64()), (Some("2026-12-03T10:00:00.000Z"), Some(2)));
        assert!(matches!(state_record("x", "[oops"), Err(CacheError::Record(_))));
    }
}
