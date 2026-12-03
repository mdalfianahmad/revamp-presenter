/**
 * Reading what the host types in the Quran view (US-020, US-021, US-022). Only the typed input is
 * read here; verse text is never touched. Messages come from `QURAN_STRINGS`.
 */
import type { SurahMeta } from "./metadata";
import { fill, QURAN_STRINGS as S } from "./strings";

const isDigits = (v: string) => v.length > 0 && [...v].every((ch) => ch >= "0" && ch <= "9");

/** Surahs whose `tname` contains `query`, ignoring case (empty for a blank or numeric query). */
export function surahMatches(query: string, surahs: SurahMeta[]): SurahMeta[] {
  const q = query.trim().toLowerCase();
  if (q.length === 0 || isDigits(q)) return [];
  return surahs.filter((s) => s.tname.toLowerCase().includes(q));
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

/** Surah by number (1 to the last) or by name (the first match). */
export function parseSurahInput(input: string, surahs: SurahMeta[]): Parsed<number> {
  const v = input.trim();
  if (isDigits(v)) {
    const n = Number(v);
    return n >= 1 && n <= surahs.length ? { ok: true, value: n } : { ok: false, message: S.noSuchSurah };
  }
  const first = surahMatches(v, surahs)[0];
  return first ? { ok: true, value: first.index } : { ok: false, message: S.noSuchSurah };
}

/** Juz number 1 to `count`. */
export function parseJuzInput(input: string, count: number): Parsed<number> {
  const v = input.trim();
  const n = isDigits(v) ? Number(v) : NaN;
  return n >= 1 && n <= count ? { ok: true, value: n } : { ok: false, message: fill(S.juzRange, { min: 1, max: count }) };
}

export interface VerseRange {
  surah: number;
  from: number;
  to: number;
}

/** `surah:ayah` or `surah:from-to` (from <= to), checked against the surah's verse count. */
export function parseVerseRange(input: string, surahs: SurahMeta[]): Parsed<VerseRange> {
  const form: Parsed<VerseRange> = { ok: false, message: S.verseForm };
  const v = input.trim();
  const colon = v.indexOf(":");
  if (colon < 1) return form;
  const surahText = v.slice(0, colon);
  const rest = v.slice(colon + 1);
  const dash = rest.indexOf("-");
  const fromText = dash === -1 ? rest : rest.slice(0, dash);
  const toText = dash === -1 ? rest : rest.slice(dash + 1);
  if (!isDigits(surahText) || !isDigits(fromText) || !isDigits(toText)) return form;
  const surah = Number(surahText);
  const from = Number(fromText);
  const to = Number(toText);
  if (surah < 1 || surah > surahs.length || from < 1 || to < from) return form;
  const count = surahs[surah - 1].ayas;
  if (to > count) return { ok: false, message: fill(S.verseCount, { surah, count }) };
  return { ok: true, value: { surah, from, to } };
}
