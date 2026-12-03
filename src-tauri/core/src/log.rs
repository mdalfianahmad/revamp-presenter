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

#[cfg(test)]
mod tests {
    // US-003 logging: rotation on the real file system (moved from core/tests/us_003_log.rs).

    use super::Logger;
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
}
