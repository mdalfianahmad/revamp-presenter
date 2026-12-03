//! US-002 config store: file behaviour on the real file system.
//! This file is also the contract test for the `serde_json` dependency of `core`
//! (it parses and writes JSON through the store).

use presenter_core::config_store::{write_atomic_with, ConfigStore, LoadOutcome, SaveError};
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

fn temp_dir(name: &str) -> PathBuf {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("revamp-{name}-{}-{nanos}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

const KNOWN: i64 = 7; // a fixed number for these tests; not the app's version constant

#[test]
fn us_002_ac1_missing_file_loads_as_missing_and_save_creates_it() {
    // US-002-AC1
    let dir = temp_dir("ac1");
    let store = ConfigStore::new(dir.clone());
    assert_eq!(store.load().unwrap(), LoadOutcome::Missing);
    store.save("{\"configVersion\":7}", KNOWN).unwrap();
    assert_eq!(fs::read_to_string(dir.join("config.json")).unwrap(), "{\"configVersion\":7}");
}

#[test]
fn us_002_ac2_killed_write_leaves_previous_file_byte_identical() {
    // US-002-AC2
    let dir = temp_dir("ac2");
    let path = dir.join("config.json");
    let before = b"{\"configVersion\":7,\"a\":1}\n".to_vec();
    fs::write(&path, &before).unwrap();
    // The write is killed after the temp file is written, before the rename.
    let result = write_atomic_with(&path, b"{\"configVersion\":7,\"a\":2}", &|| {
        Err(std::io::Error::other("killed"))
    });
    assert!(result.is_err());
    assert_eq!(fs::read(&path).unwrap(), before, "config.json must be byte-identical");
    // A later load still reads the previous content.
    let store = ConfigStore::new(dir);
    assert_eq!(
        store.load().unwrap(),
        LoadOutcome::Text(String::from_utf8(before).unwrap())
    );
}

#[test]
fn us_002_ac2_save_goes_through_a_temporary_file_in_the_same_folder() {
    // US-002-AC2
    let dir = temp_dir("ac2tmp");
    let path = dir.join("config.json");
    let seen = std::cell::RefCell::new(Vec::new());
    write_atomic_with(&path, b"{\"configVersion\":7}", &|| {
        let mut names: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        seen.borrow_mut().push(names);
        Ok(())
    })
    .unwrap();
    let during = seen.borrow()[0].clone();
    assert!(!during.contains(&"config.json".to_string()), "target not written directly: {during:?}");
    assert_eq!(during.len(), 1, "exactly one temporary file existed: {during:?}");
    let after: Vec<String> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
    assert_eq!(after, vec!["config.json".to_string()], "temp file renamed away");
}

#[test]
fn us_002_ac3_two_saves_back_to_back_leave_the_second() {
    // US-002-AC3
    let dir = temp_dir("ac3");
    let store = ConfigStore::new(dir.clone());
    let first = format!("{{\"configVersion\":7,\"pad\":\"{}\"}}", "a".repeat(50_000));
    let second = "{\"configVersion\":7,\"pad\":\"b\"}".to_string();
    store.save(&first, KNOWN).unwrap();
    store.save(&second, KNOWN).unwrap();
    assert_eq!(fs::read_to_string(dir.join("config.json")).unwrap(), second);
}

#[test]
fn us_002_ac3_two_concurrent_saves_never_mix() {
    // US-002-AC3
    for round in 0..20 {
        let dir = temp_dir(&format!("ac3c{round}"));
        let store = Arc::new(ConfigStore::new(dir.clone()));
        let a = format!("{{\"configVersion\":7,\"pad\":\"{}\"}}", "a".repeat(200_000));
        let b = format!("{{\"configVersion\":7,\"pad\":\"{}\"}}", "b".repeat(100_000));
        let (s1, a1) = (store.clone(), a.clone());
        let (s2, b1) = (store.clone(), b.clone());
        let t1 = std::thread::spawn(move || s1.save(&a1, KNOWN).unwrap());
        let t2 = std::thread::spawn(move || s2.save(&b1, KNOWN).unwrap());
        t1.join().unwrap();
        t2.join().unwrap();
        let got = fs::read_to_string(dir.join("config.json")).unwrap();
        assert!(got == a || got == b, "file is exactly one of the two saves");
    }
}

#[test]
fn us_002_ac4_invalid_json_is_renamed_to_the_next_free_corrupt_number() {
    // US-002-AC4
    let dir = temp_dir("ac4");
    fs::write(dir.join("config.json"), "{ not json").unwrap();
    fs::write(dir.join("config.corrupt-1.json"), "older damage").unwrap();
    let store = ConfigStore::new(dir.clone());
    match store.load().unwrap() {
        LoadOutcome::Corrupt { renamed_to } => assert_eq!(renamed_to, "config.corrupt-2.json"),
        other => panic!("expected Corrupt, got {other:?}"),
    }
    assert!(!dir.join("config.json").exists());
    assert_eq!(fs::read_to_string(dir.join("config.corrupt-2.json")).unwrap(), "{ not json");
    assert_eq!(fs::read_to_string(dir.join("config.corrupt-1.json")).unwrap(), "older damage");
}

#[test]
fn us_002_ac4_first_corrupt_file_is_number_one() {
    // US-002-AC4
    let dir = temp_dir("ac4b");
    fs::write(dir.join("config.json"), "").unwrap();
    let store = ConfigStore::new(dir.clone());
    assert_eq!(store.load().unwrap(), LoadOutcome::Corrupt { renamed_to: "config.corrupt-1.json".into() });
    assert!(dir.join("config.corrupt-1.json").exists());
}

#[test]
fn us_002_ac4_valid_json_that_is_not_an_object_is_corrupt() {
    // US-002-AC4
    let dir = temp_dir("ac4c");
    fs::write(dir.join("config.json"), "[1,2,3]").unwrap();
    let store = ConfigStore::new(dir);
    assert!(matches!(store.load().unwrap(), LoadOutcome::Corrupt { .. }));
}

#[test]
fn us_002_ac6_a_higher_version_on_disk_is_never_overwritten() {
    // US-002-AC6
    let dir = temp_dir("ac6");
    let newer = "{\"configVersion\":9999,\"future\":true}\n";
    fs::write(dir.join("config.json"), newer).unwrap();
    let store = ConfigStore::new(dir.clone());
    // Loading returns it untouched.
    assert_eq!(store.load().unwrap(), LoadOutcome::Text(newer.to_string()));
    // Saving is refused, and the file is byte-identical afterwards.
    let err = store.save("{\"configVersion\":7}", KNOWN).unwrap_err();
    assert!(matches!(err, SaveError::Newer { found: 9999 }));
    assert_eq!(fs::read_to_string(dir.join("config.json")).unwrap(), newer);
}

#[test]
fn us_002_ac2_a_save_that_is_not_json_is_refused_and_changes_nothing() {
    // US-002-AC2
    let dir = temp_dir("ac2bad");
    fs::write(dir.join("config.json"), "{\"configVersion\":7}").unwrap();
    let store = ConfigStore::new(dir.clone());
    assert!(matches!(store.save("{ broken", KNOWN), Err(SaveError::InvalidJson)));
    assert_eq!(fs::read_to_string(dir.join("config.json")).unwrap(), "{\"configVersion\":7}");
}
