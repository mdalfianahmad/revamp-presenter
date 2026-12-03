//! Offline cache on the real file system (US-042-AC3, US-043-AC6, the image naming rule).
use presenter_core::cache::{image_file_name, page_file_name, sha256_hex, without_query, Cache, CacheError, StoredImage, WriteStep};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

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
    use presenter_core::cache::{page_record, state_record};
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
