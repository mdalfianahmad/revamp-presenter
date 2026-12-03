/**
 * The juz map (US-021): juz n runs from its start point in the metadata file up to the verse
 * before juz n+1's start; the last juz runs to the end. No start point is written here (AC3).
 */
import type { QuranData, Verse } from "./loader";

export const JUZ_MIN = 1;

export function juzCount(q: QuranData): number {
  return q.juz.length;
}

/** Index of a verse in the whole text, in order (-1 when it does not exist). */
function position(q: QuranData, ref: { surah: number; ayah: number }): number {
  if (!(ref.surah >= 1 && ref.surah <= q.bySurah.length)) return -1;
  if (!(ref.ayah >= 1 && ref.ayah <= q.bySurah[ref.surah - 1].length)) return -1;
  let n = 0;
  for (let s = 1; s < ref.surah; s++) n += q.bySurah[s - 1].length;
  return n + ref.ayah - 1;
}

/** The verses of juz `n` (1-based), in order; empty for a juz that does not exist. */
export function juzVerses(q: QuranData, n: number): Verse[] {
  if (!Number.isInteger(n) || n < JUZ_MIN || n > q.juz.length) return [];
  const all = q.bySurah.flat();
  const from = position(q, q.juz[n - 1]);
  const to = n < q.juz.length ? position(q, q.juz[n]) : all.length;
  return all.slice(from, to);
}

/** The juz holding a verse (0 when the verse does not exist). */
export function juzOf(q: QuranData, ref: { surah: number; ayah: number }): number {
  const at = position(q, ref);
  if (at === -1) return 0;
  let found = 0;
  q.juz.forEach((j, i) => {
    if (position(q, j) <= at) found = i + 1;
  });
  return found;
}
