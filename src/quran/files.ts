/**
 * The bundled Quran files (PRD "Repo data files"): the one module that names them. They are
 * copied unchanged into the web bundle at `dist/data/` (`vite.config.ts`) and into the
 * installer's resources (`src-tauri/tauri.conf.json`). The app only ever reads them.
 */
export const DATA_FILES = {
  /** Arabic: column `arabic_tanzil_uthmani` (the other text columns are never used). */
  text: "data/quran_tanzil_uthmani_saheeh_2026-12-03.csv",
  /** English: Tanzil Saheeh International, `surah|ayah|text` lines, then a `#` footer. */
  translation: "data/en.sahih.txt",
  /** Surah names, verse counts and the 30 juz start points. */
  metadata: "data/quran-data.xml",
  /** The Tanzil copyright notice ("View notice", US-027-AC3). */
  notice: "data/TANZIL_NOTICE.txt",
} as const;

/** The only CSV columns the app reads (US-019-AC6). */
export const CSV_COLUMNS = { surah: "surah", ayah: "ayah", arabic: "arabic_tanzil_uthmani" } as const;

/** The Tanzil site, linked from the About card (US-027-AC1). */
export const TANZIL_URL = "https://tanzil.net";
