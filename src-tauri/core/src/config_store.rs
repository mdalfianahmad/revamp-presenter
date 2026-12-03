//! Config file I/O (US-002). Pure logic, no `tauri`.
//!
//! The file is `config.json` in one folder. Rules:
//! - Every save writes a temporary file in the same folder and renames it over `config.json`
//!   (never a direct write), so a crash leaves the previous file byte-identical (AC2).
//! - Saves are serialised by one lock, so two saves in quick succession leave the second (AC3).
//! - A file that is not a JSON object is renamed to `config.corrupt-N.json`, N the next free
//!   number (AC4).
//! - A file whose `configVersion` is higher than the caller knows is never overwritten (AC6).
//!
//! What the config means (seed, migrations, validation) lives in `src/config/`. This module
//! never interprets anything except `configVersion`.

use serde_json::Value;
use std::fs;
use std::io::{self, Write};
use std::path::PathBuf;
use std::sync::Mutex;

pub const CONFIG_FILE: &str = "config.json";
const TEMP_FILE: &str = "config.json.tmp";

#[derive(Debug, PartialEq, Eq)]
pub enum LoadOutcome {
    /// No `config.json`.
    Missing,
    /// The file's text exactly as stored (a JSON object).
    Text(String),
    /// The file was not a JSON object and was renamed to `renamed_to` (a name in the same folder).
    Corrupt { renamed_to: String },
}

#[derive(Debug)]
pub enum SaveError {
    /// The text is not a JSON object. Nothing was written.
    InvalidJson,
    /// The file on disk has a higher `configVersion` than the caller knows. Nothing was written.
    Newer { found: i64 },
    Io(io::Error),
}

impl From<io::Error> for SaveError {
    fn from(e: io::Error) -> Self {
        SaveError::Io(e)
    }
}

impl std::fmt::Display for SaveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SaveError::InvalidJson => write!(f, "config text is not a JSON object"),
            SaveError::Newer { found } => write!(f, "config on disk has newer configVersion {found}"),
            SaveError::Io(e) => write!(f, "{e}"),
        }
    }
}

fn version_of(text: &str) -> Option<Option<i64>> {
    match serde_json::from_str::<Value>(text) {
        Ok(Value::Object(map)) => Some(map.get("configVersion").and_then(Value::as_i64)),
        _ => None,
    }
}

/// A point inside `ConfigStore::save` where a test can stop the write, as if the process were
/// killed there (US-002-AC2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SaveStep {
    /// Half of the new bytes are in the temporary file.
    TempHalfWritten,
    /// All new bytes are in the temporary file and synced; the rename has not happened.
    TempWritten,
}

type StepHook = Box<dyn Fn(SaveStep) -> io::Result<()> + Send + Sync>;

pub struct ConfigStore {
    dir: PathBuf,
    lock: Mutex<()>,
    step_hook: Option<StepHook>,
}

impl ConfigStore {
    pub fn new(dir: PathBuf) -> Self {
        ConfigStore { dir, lock: Mutex::new(()), step_hook: None }
    }

    /// A store whose `save` calls `hook` at each `SaveStep`; an `Err` from the hook stops the save
    /// there, as a killed process would. Tests only.
    pub fn with_step_hook(dir: PathBuf, hook: impl Fn(SaveStep) -> io::Result<()> + Send + Sync + 'static) -> Self {
        ConfigStore { dir, lock: Mutex::new(()), step_hook: Some(Box::new(hook)) }
    }

    pub fn path(&self) -> PathBuf {
        self.dir.join(CONFIG_FILE)
    }

    pub fn load(&self) -> io::Result<LoadOutcome> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let path = self.path();
        let bytes = match fs::read(&path) {
            Ok(b) => b,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(LoadOutcome::Missing),
            Err(e) => return Err(e),
        };
        if let Ok(text) = String::from_utf8(bytes) {
            if version_of(&text).is_some() {
                return Ok(LoadOutcome::Text(text));
            }
        }
        let mut n = 1;
        loop {
            let name = format!("config.corrupt-{n}.json");
            let target = self.dir.join(&name);
            if !target.exists() {
                fs::rename(&path, &target)?;
                return Ok(LoadOutcome::Corrupt { renamed_to: name });
            }
            n += 1;
        }
    }

    /// Save `text` (a JSON object) as `config.json`. Refused, with nothing written, when the file
    /// on disk has a `configVersion` above `known_version`.
    pub fn save(&self, text: &str, known_version: i64) -> Result<(), SaveError> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        if version_of(text).is_none() {
            return Err(SaveError::InvalidJson);
        }
        if let Ok(existing) = fs::read_to_string(self.path()) {
            if let Some(Some(found)) = version_of(&existing) {
                if found > known_version {
                    return Err(SaveError::Newer { found });
                }
            }
        }
        fs::create_dir_all(&self.dir)?;
        self.write_temp_then_rename(text.as_bytes())?;
        Ok(())
    }

    fn step(&self, at: SaveStep) -> io::Result<()> {
        match &self.step_hook {
            Some(hook) => hook(at),
            None => Ok(()),
        }
    }

    /// Write `bytes` to `config.json.tmp` in the same folder, fsync it, then rename it over
    /// `config.json`. `config.json` is never opened for writing, so a kill at any point leaves it
    /// byte-identical (AC2). A leftover temporary file is truncated by the next save.
    fn write_temp_then_rename(&self, bytes: &[u8]) -> io::Result<()> {
        let tmp = self.dir.join(TEMP_FILE);
        let mut file = fs::File::create(&tmp)?;
        let half = bytes.len() / 2;
        file.write_all(&bytes[..half])?;
        self.step(SaveStep::TempHalfWritten)?;
        file.write_all(&bytes[half..])?;
        file.sync_all()?;
        drop(file);
        self.step(SaveStep::TempWritten)?;
        fs::rename(&tmp, self.path())
    }
}

#[cfg(test)]
mod tests {
    // US-002 config store: file behaviour on the real file system (moved from
    // core/tests/us_002_config_store.rs). Also the contract test for the `serde_json`
    // dependency of `core`: it parses and writes JSON through the store.

    use super::{ConfigStore, LoadOutcome, SaveError, SaveStep};
    use std::fs;
    use std::path::PathBuf;
    use std::sync::{Arc, Mutex};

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

    fn names_in(dir: &std::path::Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    /// `ConfigStore::save` killed at `step`: `config.json` stays byte-identical, and a later load
    /// reads the previous content.
    fn killed_save_leaves_previous_file(step: SaveStep, name: &str) {
        let dir = temp_dir(name);
        let path = dir.join("config.json");
        let before = b"{\"configVersion\":7,\"a\":1}\n".to_vec();
        fs::write(&path, &before).unwrap();
        let reached = Arc::new(Mutex::new(Vec::new()));
        let log = reached.clone();
        let store = ConfigStore::with_step_hook(dir.clone(), move |at| {
            log.lock().unwrap().push(at);
            if at == step {
                Err(std::io::Error::other("killed"))
            } else {
                Ok(())
            }
        });
        let new_text = format!("{{\"configVersion\":7,\"a\":2,\"pad\":\"{}\"}}", "x".repeat(10_000));
        let result = store.save(&new_text, KNOWN);
        assert!(result.is_err(), "the killed save reports an error");
        assert!(reached.lock().unwrap().contains(&step), "save reached {step:?}: {:?}", reached.lock().unwrap());
        assert_eq!(fs::read(&path).unwrap(), before, "config.json must be byte-identical");
        assert_eq!(
            ConfigStore::new(dir.clone()).load().unwrap(),
            LoadOutcome::Text(String::from_utf8(before).unwrap())
        );
        // The next save (the app restarted) succeeds over the leftover temporary file.
        ConfigStore::new(dir.clone()).save("{\"configVersion\":7,\"a\":3}", KNOWN).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "{\"configVersion\":7,\"a\":3}");
        assert_eq!(names_in(&dir), vec!["config.json".to_string()]);
    }

    #[test]
    fn us_002_ac2_save_killed_while_writing_the_temp_file_leaves_previous_file_byte_identical() {
        // US-002-AC2
        killed_save_leaves_previous_file(SaveStep::TempHalfWritten, "ac2half");
    }

    #[test]
    fn us_002_ac2_save_killed_before_the_rename_leaves_previous_file_byte_identical() {
        // US-002-AC2
        killed_save_leaves_previous_file(SaveStep::TempWritten, "ac2full");
    }

    #[test]
    fn us_002_ac2_save_writes_a_temporary_file_and_renames_it_over_config_json() {
        // US-002-AC2
        let dir = temp_dir("ac2tmp");
        let path = dir.join("config.json");
        let before = "{\"configVersion\":7,\"a\":1}";
        fs::write(&path, before).unwrap();
        let new_text = "{\"configVersion\":7,\"a\":2}";
        let seen = Arc::new(Mutex::new(Vec::new()));
        let (log, at_dir) = (seen.clone(), dir.clone());
        let store = ConfigStore::with_step_hook(dir.clone(), move |step| {
            // At each step: what config.json holds, and the other files with their content.
            let target = fs::read_to_string(at_dir.join("config.json")).unwrap();
            let others: Vec<(String, String)> = names_in(&at_dir)
                .into_iter()
                .filter(|n| n != "config.json")
                .map(|n| {
                    let text = fs::read_to_string(at_dir.join(&n)).unwrap();
                    (n, text)
                })
                .collect();
            log.lock().unwrap().push((step, target, others));
            Ok(())
        });
        store.save(new_text, KNOWN).unwrap();
        let seen = seen.lock().unwrap();
        let steps: Vec<SaveStep> = seen.iter().map(|(s, _, _)| *s).collect();
        assert_eq!(steps, vec![SaveStep::TempHalfWritten, SaveStep::TempWritten], "save went through both steps");
        let (_, target, others) = &seen[1];
        assert_eq!(target, before, "config.json untouched until the rename");
        assert_eq!(others.len(), 1, "exactly one temporary file: {others:?}");
        assert_eq!(others[0].1, new_text, "the temporary file holds the whole new text");
        assert_eq!(fs::read_to_string(&path).unwrap(), new_text);
        assert_eq!(names_in(&dir), vec!["config.json".to_string()], "temp file renamed away");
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
}
