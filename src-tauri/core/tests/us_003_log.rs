//! US-003 logging: rotation on the real file system.
use presenter_core::log::Logger;
use std::fs;
use std::path::PathBuf;

fn temp_dir(name: &str) -> PathBuf {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let dir = std::env::temp_dir().join(format!("revamp-log-{name}-{}-{nanos}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn files(dir: &PathBuf) -> Vec<(String, u64)> {
    let mut v: Vec<(String, u64)> = fs::read_dir(dir)
        .unwrap()
        .map(|e| {
            let e = e.unwrap();
            (e.file_name().to_string_lossy().into_owned(), e.metadata().unwrap().len())
        })
        .collect();
    v.sort();
    v
}

#[test]
fn us_003_ac2_each_append_is_one_line_in_the_active_file() {
    // US-003-AC2
    let dir = temp_dir("ac2");
    let log = Logger::new(dir.clone());
    log.append("2026-12-03T10:00:00Z PAGE-FETCH-TIMEOUT url=https://x status=none").unwrap();
    log.append("2026-12-03T10:00:01Z CONFIG-CORRUPT os=denied").unwrap();
    let text = fs::read_to_string(dir.join("revamp.log")).unwrap();
    assert_eq!(text.lines().count(), 2);
    assert!(text.ends_with('\n'));
}

#[test]
fn us_003_ac2_a_line_with_a_newline_inside_is_still_one_line() {
    // US-003-AC2
    let dir = temp_dir("ac2nl");
    let log = Logger::new(dir.clone());
    log.append("a\nb\r\nc").unwrap();
    let text = fs::read_to_string(dir.join("revamp.log")).unwrap();
    assert_eq!(text.lines().count(), 1);
}

#[test]
fn us_003_ac3_rotates_at_1_mb_and_keeps_5_files() {
    // US-003-AC3
    let dir = temp_dir("ac3");
    let log = Logger::new(dir.clone());
    let line = format!("2026-12-03T10:00:00Z TEST-CODE {}", "x".repeat(968)); // 1000 bytes with newline
    for i in 0..9000 {
        log.append(&format!("{i:05} {line}")).unwrap();
    }
    let listed = files(&dir);
    assert_eq!(listed.len(), 5, "exactly 5 files kept: {listed:?}");
    for (name, size) in &listed {
        assert!(*size <= 1024 * 1024, "{name} is {size} bytes, over 1 MB");
    }
    let names: Vec<&str> = listed.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names, vec!["revamp.1.log", "revamp.2.log", "revamp.3.log", "revamp.4.log", "revamp.log"]);
    // Newest line is in the active file; oldest lines were dropped.
    let active = fs::read_to_string(dir.join("revamp.log")).unwrap();
    assert!(active.contains("08999 "));
    let all: String = names.iter().map(|n| fs::read_to_string(dir.join(n)).unwrap()).collect();
    assert!(!all.contains("00000 "), "the oldest line was rotated out");
}

#[test]
fn us_003_ac3_below_1_mb_nothing_rotates() {
    // US-003-AC3
    let dir = temp_dir("ac3small");
    let log = Logger::new(dir.clone());
    for _ in 0..100 {
        log.append("short line").unwrap();
    }
    assert_eq!(files(&dir).len(), 1);
}
