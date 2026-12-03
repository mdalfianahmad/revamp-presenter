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
use std::io;
use std::path::{Path, PathBuf};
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

/// Write `bytes` to a temporary file next to `path`, call `between` (a test hook that can
/// simulate a kill: returning `Err` stops before the rename), then rename over `path`.
pub fn write_atomic_with(path: &Path, bytes: &[u8], between: &dyn Fn() -> io::Result<()>) -> io::Result<()> {
    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    let tmp = dir.join(TEMP_FILE);
    fs::write(&tmp, bytes)?;
    if let Err(e) = between() {
        // Killed before the rename: the temporary file may remain, `path` is untouched.
        return Err(e);
    }
    fs::rename(&tmp, path)
}

/// Temp-file-then-rename write.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    write_atomic_with(path, bytes, &|| Ok(()))
}

fn version_of(text: &str) -> Option<Option<i64>> {
    match serde_json::from_str::<Value>(text) {
        Ok(Value::Object(map)) => Some(map.get("configVersion").and_then(Value::as_i64)),
        _ => None,
    }
}

pub struct ConfigStore {
    dir: PathBuf,
    lock: Mutex<()>,
}

impl ConfigStore {
    pub fn new(dir: PathBuf) -> Self {
        ConfigStore { dir, lock: Mutex::new(()) }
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
        write_atomic(&self.path(), text.as_bytes())?;
        Ok(())
    }
}
