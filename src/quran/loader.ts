/**
 * Quran data loader (US-019). Reads the three bundled files as bytes, decodes them strictly
 * (invalid UTF-8 is a failure, never replaced) and builds the verse list:
 * - Arabic from the CSV column `arabic_tanzil_uthmani`, English from the Tanzil translation file; the other
 *   CSV columns are never read (US-019-AC6).
 * - Every string is kept exactly as stored (PRD "Text rule").
 * - The counts are checked against the metadata: 114 surahs, each with its `ayas` verses, 6,236
 *   in all, each with its English line, and 30 juz start points that exist (US-019-AC2, AC5).
 * Any failure is a `QuranDataError`; the view then shows QURAN-DATA and offers no verses.
 */
import { parseCsv } from "./csv";
import { CSV_COLUMNS, DATA_FILES } from "./files";
import { parseMetadata, type JuzStart, type SurahMeta } from "./metadata";
import { parseTranslation } from "./translation";

export interface Verse {
  surah: number;
  ayah: number;
  arabic: string;
  translation: string;
}

export interface QuranData {
  surahs: SurahMeta[];
  /** Verses by surah: `bySurah[n - 1]` holds surah n in order. */
  bySurah: Verse[][];
  /** Juz start points from the metadata, in order (juz 1 first). */
  juz: JuzStart[];
  total: number;
}

export interface QuranTexts {
  text: string;
  translation: string;
  metadata: string;
}

/** The data failed its check (missing file, bad encoding, wrong count). */
export class QuranDataError extends Error {
  constructor(reason: string) {
    super(`QURAN-DATA: ${reason}`);
  }
}

/** The total the PRD records for the bundled text (Repo data files: 6,236 rows). */
export const VERSE_TOTAL = 6236;
const SURAH_COUNT = 114;
const JUZ_COUNT = 30;

export function buildQuran(texts: QuranTexts): QuranData {
  const meta = parseMetadata(texts.metadata);
  if (meta.surahs.length !== SURAH_COUNT) throw new QuranDataError("surah count");
  meta.surahs.forEach((s, i) => {
    if (s.index !== i + 1 || !(s.ayas > 0) || s.name.length === 0 || s.tname.length === 0) throw new QuranDataError("surah metadata");
  });
  const rows = parseCsv(texts.text);
  const header = rows[0] ?? [];
  const col = {
    surah: header.indexOf(CSV_COLUMNS.surah),
    ayah: header.indexOf(CSV_COLUMNS.ayah),
    arabic: header.indexOf(CSV_COLUMNS.arabic),
  };
  if (col.surah === -1 || col.ayah === -1 || col.arabic === -1) throw new QuranDataError("columns");
  const english = parseTranslation(texts.translation);
  const bySurah: Verse[][] = meta.surahs.map(() => []);
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const surah = Number(row[col.surah]);
    const ayah = Number(row[col.ayah]);
    const arabic = row[col.arabic];
    if (!Number.isInteger(surah) || surah < 1 || surah > SURAH_COUNT || typeof arabic !== "string") throw new QuranDataError("row");
    const list = bySurah[surah - 1];
    if (ayah !== list.length + 1) throw new QuranDataError("verse order");
    const translation = english.get(`${surah}:${ayah}`);
    if (translation === undefined) throw new QuranDataError("translation line");
    list.push({ surah, ayah, arabic, translation });
  }
  let total = 0;
  meta.surahs.forEach((s, i) => {
    if (bySurah[i].length !== s.ayas) throw new QuranDataError("verse count");
    total += s.ayas;
  });
  if (total !== VERSE_TOTAL || english.size !== total) throw new QuranDataError("verse total");
  if (meta.juz.length !== JUZ_COUNT) throw new QuranDataError("juz count");
  meta.juz.forEach((j, i) => {
    const prev = meta.juz[i - 1];
    const exists = Number.isInteger(j.surah) && j.surah >= 1 && j.surah <= SURAH_COUNT && j.ayah >= 1 && j.ayah <= meta.surahs[j.surah - 1].ayas;
    const after = !prev || j.surah > prev.surah || (j.surah === prev.surah && j.ayah > prev.ayah);
    if (j.index !== i + 1 || !exists || !after) throw new QuranDataError("juz start");
  });
  if (meta.juz[0].surah !== 1 || meta.juz[0].ayah !== 1) throw new QuranDataError("juz start");
  return { surahs: meta.surahs, bySurah, juz: meta.juz, total };
}

function decodeStrict(bytes: Uint8Array): string {
  try {
    // `ignoreBOM: true` keeps a byte order mark as a character instead of dropping it.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new QuranDataError("encoding");
  }
}

/** Read the three files through `read` and build the data. Rejects with `QuranDataError`. */
export async function loadQuran(read: (path: string) => Promise<Uint8Array>): Promise<QuranData> {
  let bytes: Uint8Array[];
  try {
    bytes = await Promise.all([read(DATA_FILES.text), read(DATA_FILES.translation), read(DATA_FILES.metadata)]);
  } catch {
    throw new QuranDataError("missing file");
  }
  return buildQuran({ text: decodeStrict(bytes[0]), translation: decodeStrict(bytes[1]), metadata: decodeStrict(bytes[2]) });
}

const loads = new WeakMap<object, Promise<QuranData>>();

/** One load per bridge (the data never changes while the app runs). */
export function loadQuranOnce(bridge: { readBundled(path: string): Promise<Uint8Array> }): Promise<QuranData> {
  let p = loads.get(bridge);
  if (!p) {
    p = loadQuran((path) => bridge.readBundled(path));
    loads.set(bridge, p);
  }
  return p;
}
