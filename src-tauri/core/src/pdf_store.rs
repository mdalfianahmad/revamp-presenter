//! Slide PDF store (US-016-AC2). A picked PDF is copied into the app-data folder under a new,
//! unique name (`<slot>-<n>.pdf`): written to `<name>.tmp`, synced, then renamed. The caller
//! records the slot in config only after `save` returns, so a copy killed midway leaves the
//! slot's previous file and record unchanged. Old files of a slot are removed by the next
//! completed save, except the one the config still points at (`keep`).
//!
//! Only names this store makes can be read (`is_store_file_name`): no path from the page
//! reaches the file system.

use std::fs;
use std::io::{self, Write};
use std::path::PathBuf;
use std::sync::Mutex;

/// The three slots (PRD `pdf.slots`).
pub const SLOTS: [&str; 3] = ["remind", "btb-zikir", "btb-dua"];
/// The folder under app data where copies live.
pub const PDF_DIR: &str = "pdfs";
const PDF_HEADER: &[u8] = b"%PDF-";

#[derive(Debug, PartialEq, Eq)]
pub enum PdfError {
    /// Not a slot this app knows.
    Slot(String),
    /// The bytes do not start with the PDF header (US-016-AC3).
    Invalid,
    /// The name is not one this store makes.
    Name(String),
    /// The copy is missing or unreadable (US-018-AC2).
    Missing(String),
    Io(String),
}

impl std::fmt::Display for PdfError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PdfError::Slot(s) => write!(f, "PDF-SAVE: unknown slot {s}"),
            PdfError::Invalid => write!(f, "PDF-INVALID: not a PDF file"),
            PdfError::Name(n) => write!(f, "PDF-MISSING: not a stored PDF name: {n}"),
            PdfError::Missing(e) => write!(f, "PDF-MISSING: {e}"),
            PdfError::Io(e) => write!(f, "PDF-SAVE: {e}"),
        }
    }
}

/// A point inside `PdfStore::save` where a test can stop the copy, as if killed there.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CopyStep {
    TempHalfWritten,
    TempWritten,
}

type StepHook = Box<dyn Fn(CopyStep) -> io::Result<()> + Send + Sync>;

pub struct PdfStore {
    dir: PathBuf,
    lock: Mutex<()>,
    step_hook: Option<StepHook>,
}

/// Same rule as `hasPdfHeader` in `src/platform/memory.ts`.
pub fn is_pdf_header(bytes: &[u8]) -> bool {
    bytes.starts_with(PDF_HEADER)
}

/// `<slot>-<n>.pdf` with a known slot and a decimal `n`.
pub fn is_store_file_name(name: &str) -> bool {
    SLOTS.iter().any(|slot| {
        name.strip_prefix(slot)
            .and_then(|r| r.strip_prefix('-'))
            .and_then(|r| r.strip_suffix(".pdf"))
            .is_some_and(|n| !n.is_empty() && n.len() <= 12 && n.bytes().all(|b| b.is_ascii_digit()))
    })
}

/// UTC ISO-8601 (`YYYY-MM-DDTHH:MM:SS.000Z`) for seconds since the Unix epoch.
pub fn iso_utc(secs: u64) -> String {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    // Civil-from-days (Howard Hinnant).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.000Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

impl PdfStore {
    pub fn new(dir: PathBuf) -> Self {
        PdfStore { dir, lock: Mutex::new(()), step_hook: None }
    }

    /// A store whose `save` calls `hook` at each `CopyStep`; an `Err` stops the copy there. Tests only.
    pub fn with_step_hook(dir: PathBuf, hook: impl Fn(CopyStep) -> io::Result<()> + Send + Sync + 'static) -> Self {
        PdfStore { dir, lock: Mutex::new(()), step_hook: Some(Box::new(hook)) }
    }

    pub fn dir(&self) -> &PathBuf {
        &self.dir
    }

    fn step(&self, at: CopyStep) -> io::Result<()> {
        match &self.step_hook {
            Some(hook) => hook(at),
            None => Ok(()),
        }
    }

    /// Copy `bytes` for `slot` under a new name and return that name once the copy is complete.
    /// Files of the slot other than the new one and `keep` are removed afterwards.
    pub fn save(&self, slot: &str, bytes: &[u8], keep: Option<&str>) -> Result<String, PdfError> {
        if !SLOTS.contains(&slot) {
            return Err(PdfError::Slot(slot.into()));
        }
        if !is_pdf_header(bytes) {
            return Err(PdfError::Invalid);
        }
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let io = |e: io::Error| PdfError::Io(e.to_string());
        fs::create_dir_all(&self.dir).map_err(io)?;
        let mut n = 1u64;
        while self.dir.join(format!("{slot}-{n}.pdf")).exists() || (keep == Some(&format!("{slot}-{n}.pdf"))) {
            n += 1;
        }
        let name = format!("{slot}-{n}.pdf");
        let tmp = self.dir.join(format!("{name}.tmp"));
        let mut file = fs::File::create(&tmp).map_err(io)?;
        let half = bytes.len() / 2;
        file.write_all(&bytes[..half]).map_err(io)?;
        self.step(CopyStep::TempHalfWritten).map_err(io)?;
        file.write_all(&bytes[half..]).map_err(io)?;
        file.sync_all().map_err(io)?;
        drop(file);
        self.step(CopyStep::TempWritten).map_err(io)?;
        fs::rename(&tmp, self.dir.join(&name)).map_err(io)?;
        self.prune(slot, &name, keep);
        Ok(name)
    }

    /// Remove the slot's other copies and leftover temporary files (best effort).
    fn prune(&self, slot: &str, new_name: &str, keep: Option<&str>) {
        let Ok(entries) = fs::read_dir(&self.dir) else { return };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let base = name.strip_suffix(".tmp").unwrap_or(&name);
            let of_slot = is_store_file_name(base) && base.strip_prefix(slot).is_some_and(|r| r.starts_with('-') && r[1..].bytes().next().is_some_and(|b| b.is_ascii_digit()));
            if of_slot && name != new_name && Some(name.as_str()) != keep {
                let _ = fs::remove_file(entry.path());
            }
        }
    }

    /// The bytes of a stored copy.
    pub fn read(&self, name: &str) -> Result<Vec<u8>, PdfError> {
        if !is_store_file_name(name) {
            return Err(PdfError::Name(name.into()));
        }
        fs::read(self.dir.join(name)).map_err(|e| PdfError::Missing(e.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    fn temp_dir(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("revamp-pdf-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn names_in(dir: &std::path::Path) -> Vec<String> {
        let mut v: Vec<String> = fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        v.sort();
        v
    }

    fn pdf(tag: &str) -> Vec<u8> {
        format!("%PDF-1.4\n% {tag}\n{}\n%%EOF\n", "x".repeat(4_000)).into_bytes()
    }

    #[test]
    fn us_016_ac2_save_copies_under_a_new_name_and_reads_back_byte_identical() {
        // US-016-AC2
        let dir = temp_dir("save");
        let store = PdfStore::new(dir.clone());
        let a = store.save("remind", &pdf("a"), None).unwrap();
        assert_eq!(a, "remind-1.pdf");
        assert_eq!(store.read(&a).unwrap(), pdf("a"));
        let b = store.save("remind", &pdf("b"), Some(&a)).unwrap();
        assert_ne!(a, b);
        // The previous copy is kept while the config still points at it.
        assert_eq!(names_in(&dir), vec!["remind-1.pdf", "remind-2.pdf"]);
        let c = store.save("remind", &pdf("c"), Some(&b)).unwrap();
        assert_eq!(names_in(&dir), vec![b.clone(), c.clone()]);
        // Other slots are not touched.
        let z = store.save("btb-zikir", &pdf("z"), None).unwrap();
        store.save("remind", &pdf("d"), Some(&c)).unwrap();
        assert!(names_in(&dir).contains(&z));
    }

    fn killed_copy_leaves_previous(step: CopyStep, name: &str) {
        // US-016-AC2
        let dir = temp_dir(name);
        let first = PdfStore::new(dir.clone()).save("remind", &pdf("old"), None).unwrap();
        let reached = Arc::new(Mutex::new(Vec::new()));
        let log = reached.clone();
        let store = PdfStore::with_step_hook(dir.clone(), move |at| {
            log.lock().unwrap().push(at);
            if at == step { Err(io::Error::other("killed")) } else { Ok(()) }
        });
        assert!(store.save("remind", &pdf("new"), Some(&first)).is_err());
        assert!(reached.lock().unwrap().contains(&step));
        // The previous file is still there, byte-identical, and readable by its recorded name.
        assert_eq!(PdfStore::new(dir.clone()).read(&first).unwrap(), pdf("old"));
        assert!(!names_in(&dir).iter().any(|n| n.ends_with(".pdf") && n != &first), "{:?}", names_in(&dir));
        // The next save (restart) succeeds and clears the leftover temporary file.
        let next = PdfStore::new(dir.clone()).save("remind", &pdf("again"), Some(&first)).unwrap();
        assert_eq!(names_in(&dir), {
            let mut v = vec![first.clone(), next.clone()];
            v.sort();
            v
        });
    }

    #[test]
    fn us_016_ac2_copy_killed_halfway_leaves_the_previous_file() {
        // US-016-AC2
        killed_copy_leaves_previous(CopyStep::TempHalfWritten, "half");
    }

    #[test]
    fn us_016_ac2_copy_killed_before_the_rename_leaves_the_previous_file() {
        // US-016-AC2
        killed_copy_leaves_previous(CopyStep::TempWritten, "rename");
    }

    #[test]
    fn us_016_ac3_bytes_that_are_not_a_pdf_are_refused_and_nothing_is_written() {
        // US-016-AC3
        let dir = temp_dir("invalid");
        let store = PdfStore::new(dir.clone());
        assert_eq!(store.save("remind", b"PK\x03\x04 not a pdf", None), Err(PdfError::Invalid));
        assert_eq!(store.save("remind", b"", None), Err(PdfError::Invalid));
        assert!(names_in(&dir).is_empty());
        assert!(PdfError::Invalid.to_string().starts_with("PDF-INVALID"));
    }

    #[test]
    fn us_018_ac2_a_missing_copy_or_a_foreign_name_reads_as_pdf_missing() {
        // US-018-AC2
        let store = PdfStore::new(temp_dir("missing"));
        assert!(store.read("remind-9.pdf").unwrap_err().to_string().starts_with("PDF-MISSING"));
        for bad in ["../config.json", "remind-1.pdf/../x", "other-1.pdf", "remind-.pdf", "remind-1.PDF", "/etc/passwd"] {
            assert!(matches!(store.read(bad), Err(PdfError::Name(_))), "{bad}");
        }
        assert!(matches!(store.save("../x", &pdf("a"), None), Err(PdfError::Slot(_))));
    }

    #[test]
    fn iso_utc_formats_fixed_instants() {
        assert_eq!(iso_utc(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso_utc(1_772_000_000), "2026-02-25T06:13:20.000Z");
        assert_eq!(iso_utc(951_782_400), "2000-02-29T00:00:00.000Z");
    }
}
