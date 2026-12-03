//! Rotating text log (US-003-AC3). Pure logic, no `tauri`.
//!
//! The line text is built by the caller (`src/log/format.ts`); this module only appends and
//! rotates. Active file `revamp.log`; rotated files `revamp.1.log` (newest) to
//! `revamp.4.log`. Five files in total are kept; each is at most 1 MB (1,048,576 bytes).

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::PathBuf;
use std::sync::Mutex;

pub const LOG_MAX_BYTES: u64 = 1024 * 1024;
pub const LOG_KEEP_FILES: usize = 5;
const ACTIVE: &str = "revamp.log";

pub struct Logger {
    dir: PathBuf,
    lock: Mutex<()>,
}

fn rotated_name(n: usize) -> String {
    format!("revamp.{n}.log")
}

impl Logger {
    pub fn new(dir: PathBuf) -> Self {
        Logger { dir, lock: Mutex::new(()) }
    }

    pub fn dir(&self) -> &PathBuf {
        &self.dir
    }

    /// Append one line (any newline characters inside it become spaces).
    pub fn append(&self, line: &str) -> io::Result<()> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        fs::create_dir_all(&self.dir)?;
        let mut text: String = line.chars().map(|c| if c == '\n' || c == '\r' { ' ' } else { c }).collect();
        text.push('\n');
        let active = self.dir.join(ACTIVE);
        let size = fs::metadata(&active).map(|m| m.len()).unwrap_or(0);
        if size > 0 && size + text.len() as u64 > LOG_MAX_BYTES {
            self.rotate()?;
        }
        let mut f = OpenOptions::new().create(true).append(true).open(&active)?;
        f.write_all(text.as_bytes())
    }

    fn rotate(&self) -> io::Result<()> {
        let rotated = LOG_KEEP_FILES - 1;
        let oldest = self.dir.join(rotated_name(rotated));
        if oldest.exists() {
            fs::remove_file(&oldest)?;
        }
        for n in (1..rotated).rev() {
            let from = self.dir.join(rotated_name(n));
            if from.exists() {
                fs::rename(&from, self.dir.join(rotated_name(n + 1)))?;
            }
        }
        fs::rename(self.dir.join(ACTIVE), self.dir.join(rotated_name(1)))
    }
}
