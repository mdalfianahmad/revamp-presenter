/**
 * The basmalah line (US-024). In the stored text, verse 1 of every surah except 1 and 9 begins
 * with the basmalah as its first four space-separated words. Display splits that stored verse at
 * its fourth space: the words before it are the line, the rest is verse 1. No basmalah string
 * exists in the code; the line is always that surah's own stored words (AC3), and
 * `basmalah + " " + rest` is the stored string exactly (AC2).
 */

/** The surahs whose verse 1 is shown whole: 1 (the basmalah is the verse) and 9 (none). */
const NO_LINE = new Set([1, 9]);
const WORDS = 4;

export interface BasmalahSplit {
  basmalah: string;
  rest: string;
}

/** The line and the remainder for a verse shown at the start of its surah, or null. */
export function splitBasmalah(v: { surah: number; ayah: number; arabic: string }): BasmalahSplit | null {
  if (v.ayah !== 1 || NO_LINE.has(v.surah)) return null;
  let at = -1;
  for (let i = 0; i < WORDS; i++) {
    at = v.arabic.indexOf(" ", at + 1);
    if (at === -1) return null;
  }
  return { basmalah: v.arabic.slice(0, at), rest: v.arabic.slice(at + 1) };
}
