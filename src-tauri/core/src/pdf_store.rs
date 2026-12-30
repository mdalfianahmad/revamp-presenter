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

/// The slots (PRD `pdf.slots`).
pub const SLOTS: [&str; 4] = ["remind", "btb-zikir", "btb-dua", "hadrah-basaudan"];
/// The folder under app data where copies live.
pub const PDF_DIR: &str = "pdfs";
/// Session 20 (Alfian's request, 5 December 2026): the name prefix of a qasidah PDF added in the
/// app (`qasidah-<n>.pdf`). Not a slot: any number of them live side by side, each kept until it
/// is removed.
pub const ADDED_PREFIX: &str = "qasidah";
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

/// Session 20: `qasidah-<n>.pdf` with a decimal `n`.
pub fn is_added_file_name(name: &str) -> bool {
    name.strip_prefix(ADDED_PREFIX)
        .and_then(|r| r.strip_prefix('-'))
        .and_then(|r| r.strip_suffix(".pdf"))
        .is_some_and(|n| !n.is_empty() && n.len() <= 12 && n.bytes().all(|b| b.is_ascii_digit()))
}

/// `<slot>-<n>.pdf` with a known slot and a decimal `n`; session 20: or an added qasidah's name.
pub fn is_store_file_name(name: &str) -> bool {
    is_added_file_name(name)
        || SLOTS.iter().any(|slot| {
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
        let name = self.copy_new(slot, bytes, keep.as_slice())?;
        self.prune(slot, &name, keep);
        Ok(name)
    }

    /// Copy `bytes` to a new `<prefix>-<n>.pdf` (temporary file, sync, rename), a name no file and no
    /// name in `taken` has; the caller holds the lock.
    fn copy_new(&self, prefix: &str, bytes: &[u8], taken: &[&str]) -> Result<String, PdfError> {
        let io = |e: io::Error| PdfError::Io(e.to_string());
        fs::create_dir_all(&self.dir).map_err(io)?;
        let mut n = 1u64;
        while self.dir.join(format!("{prefix}-{n}.pdf")).exists() || taken.contains(&format!("{prefix}-{n}.pdf").as_str()) {
            n += 1;
        }
        let name = format!("{prefix}-{n}.pdf");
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

    /// Session 20: copy an added qasidah's PDF under a new name and return that name once the copy
    /// is complete. No other stored file is touched, except leftover temporary added copies.
    pub fn save_added(&self, bytes: &[u8]) -> Result<String, PdfError> {
        self.save_added_avoiding(bytes, &[])
    }

    /// Session 20 fix: as `save_added`, and never under a name in `taken` (the names the app's records
    /// hold, even when a record's file is missing), so a new copy never takes an existing record's id.
    pub fn save_added_avoiding(&self, bytes: &[u8], taken: &[&str]) -> Result<String, PdfError> {
        if !is_pdf_header(bytes) {
            return Err(PdfError::Invalid);
        }
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        // Leftover temporary files of an earlier add that was cut off.
        if let Ok(entries) = fs::read_dir(&self.dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                if name.strip_suffix(".tmp").is_some_and(is_added_file_name) {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
        self.copy_new(ADDED_PREFIX, bytes, taken).inspect_err(|_| {
            // A copy that failed (not a killed process) leaves no partial file behind.
            if let Ok(entries) = fs::read_dir(&self.dir) {
                for entry in entries.flatten() {
                    let name = entry.file_name().to_string_lossy().into_owned();
                    if name.strip_suffix(".tmp").is_some_and(is_added_file_name) {
                        let _ = fs::remove_file(entry.path());
                    }
                }
            }
        })
    }

    /// Session 20: delete an added qasidah's copy. Only added names; a copy already gone is not an error.
    pub fn remove_added(&self, name: &str) -> Result<(), PdfError> {
        if !is_added_file_name(name) {
            return Err(PdfError::Name(name.into()));
        }
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        match fs::remove_file(self.dir.join(name)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(PdfError::Io(e.to_string())),
            _ => Ok(()),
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

    // No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF (US-016-AC2 machinery)
    #[test]
    fn s20_added_qasidah_copies_under_new_names_side_by_side_and_reads_back() {
        // US-016-AC2
        let dir = temp_dir("added");
        let store = PdfStore::new(dir.clone());
        let slot = store.save("remind", &pdf("slot"), None).unwrap();
        let a = store.save_added(&pdf("a")).unwrap();
        let b = store.save_added(&pdf("b")).unwrap();
        assert_eq!(a, "qasidah-1.pdf");
        assert_eq!(b, "qasidah-2.pdf");
        assert_eq!(store.read(&a).unwrap(), pdf("a"));
        assert_eq!(store.read(&b).unwrap(), pdf("b"));
        // Each added copy is kept (unlike a slot's), and slot copies are not touched either way.
        store.save("remind", &pdf("slot2"), Some(&slot)).unwrap();
        assert!(names_in(&dir).contains(&a) && names_in(&dir).contains(&b));
        assert!(names_in(&dir).contains(&slot));
        assert!(is_added_file_name(&a) && is_store_file_name(&a));
        for bad in ["qasidah-.pdf", "qasidah-1.PDF", "qasidah-x.pdf", "../qasidah-1.pdf", "qasidah-1.pdf.tmp", "remind-1.pdf", "qasidah", ""] {
            assert!(!is_added_file_name(bad), "{bad}");
        }
    }

    // No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF (US-016-AC3)
    #[test]
    fn s20_added_qasidah_that_is_not_a_pdf_is_refused_and_nothing_is_written() {
        // US-016-AC3
        let dir = temp_dir("added-invalid");
        let store = PdfStore::new(dir.clone());
        assert_eq!(store.save_added(b"GIF89a not a pdf"), Err(PdfError::Invalid));
        assert_eq!(store.save_added(b""), Err(PdfError::Invalid));
        assert!(names_in(&dir).is_empty());
    }

    // No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF (US-016-AC2)
    #[test]
    fn s20_added_qasidah_copy_killed_midway_leaves_no_new_pdf_and_the_next_add_clears_the_temp() {
        // US-016-AC2
        for step in [CopyStep::TempHalfWritten, CopyStep::TempWritten] {
            let dir = temp_dir("added-killed");
            let first = PdfStore::new(dir.clone()).save_added(&pdf("old")).unwrap();
            let store = PdfStore::with_step_hook(dir.clone(), move |at| if at == step { Err(io::Error::other("killed")) } else { Ok(()) });
            assert!(store.save_added(&pdf("new")).is_err());
            // No new PDF and no partial file; the earlier copy is untouched.
            assert_eq!(names_in(&dir), vec![first.clone()]);
            // A process killed midway leaves its temporary file: the next add clears it.
            fs::write(dir.join("qasidah-7.pdf.tmp"), b"%PDF-half").unwrap();
            assert_eq!(PdfStore::new(dir.clone()).read(&first).unwrap(), pdf("old"));
            let next = PdfStore::new(dir.clone()).save_added(&pdf("again")).unwrap();
            let mut want = vec![first.clone(), next];
            want.sort();
            assert_eq!(names_in(&dir), want);
        }
    }

    // No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF (US-016-AC2 machinery)
    #[test]
    fn s20_a_new_added_copy_never_takes_a_name_a_record_holds_even_when_its_file_is_missing() {
        // US-016-AC2
        let dir = temp_dir("added-taken");
        let store = PdfStore::new(dir.clone());
        // Records hold qasidah-1 and qasidah-2, but qasidah-1's file is missing: the copy is qasidah-3.
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("qasidah-2.pdf"), pdf("two")).unwrap();
        let next = store.save_added_avoiding(&pdf("new"), &["qasidah-1.pdf", "qasidah-2.pdf"]).unwrap();
        assert_eq!(next, "qasidah-3.pdf");
        // A gap a record holds is skipped, a free one is used.
        let gap = store.save_added_avoiding(&pdf("gap"), &["qasidah-1.pdf", "qasidah-2.pdf", "qasidah-3.pdf", "qasidah-4.pdf"]).unwrap();
        assert_eq!(gap, "qasidah-5.pdf");
        assert_eq!(store.save_added_avoiding(&pdf("free"), &["qasidah-2.pdf"]).unwrap(), "qasidah-1.pdf");
        // Names that are not added names change nothing.
        assert_eq!(store.save_added_avoiding(&pdf("x"), &["remind-6.pdf", "../qasidah-6.pdf", ""]).unwrap(), "qasidah-4.pdf");
        assert_eq!(store.read(&next).unwrap(), pdf("new"));
    }

    // No PRD criterion: Alfian's request, 5 December 2026: remove an added qasidah
    // US-016-AC1 (30 December 2026: four slots)
    #[test]
    fn us_016_ac1_the_hadrah_slot_stores_and_reads_its_pdf() {
        let store = PdfStore::new(temp_dir("hadrah-slot"));
        let saved = store.save("hadrah-basaudan", &pdf("hadrah"), None).unwrap();
        assert_eq!(saved, "hadrah-basaudan-1.pdf");
        assert_eq!(store.read(&saved).unwrap(), pdf("hadrah"));
        assert!(store.save("hadrah", &pdf("x"), None).is_err());
    }

    #[test]
    fn s20_removing_an_added_qasidah_deletes_only_its_copy_and_refuses_other_names() {
        let dir = temp_dir("added-remove");
        let store = PdfStore::new(dir.clone());
        let slot = store.save("btb-dua", &pdf("slot"), None).unwrap();
        let a = store.save_added(&pdf("a")).unwrap();
        let b = store.save_added(&pdf("b")).unwrap();
        store.remove_added(&a).unwrap();
        let mut want = vec![b.clone(), slot.clone()];
        want.sort();
        assert_eq!(names_in(&dir), want);
        assert!(store.read(&a).unwrap_err().to_string().starts_with("PDF-MISSING"));
        // Already gone: not an error (a second press, or a file removed by hand).
        store.remove_added(&a).unwrap();
        fs::write(dir.join("config.json"), b"{}").unwrap();
        for bad in [slot.as_str(), "../config.json", "config.json", "qasidah-2.pdf/../config.json", "qasidah-x.pdf", "/etc/passwd", ""] {
            assert!(matches!(store.remove_added(bad), Err(PdfError::Name(_))), "{bad}");
        }
        assert!(names_in(&dir).contains(&slot) && names_in(&dir).contains(&b) && names_in(&dir).contains(&"config.json".to_string()));
    }

    #[test]
    fn iso_utc_formats_fixed_instants() {
        assert_eq!(iso_utc(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso_utc(1_772_000_000), "2026-02-25T06:13:20.000Z");
        assert_eq!(iso_utc(951_782_400), "2000-02-29T00:00:00.000Z");
    }
}
