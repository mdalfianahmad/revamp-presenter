/**
 * The `quran` live content a Send copies (PRD Content kinds: verse list, text mode, scale percent,
 * current page). Verse strings are the stored ones, untouched. Besides session 3's fields the
 * payload carries:
 * - `names`: the surah names of the verses (from the metadata) for the audience page header;
 * - `seq`: a number new at every Send, so the audience tells a new Send from a page or zoom step;
 * - `startAt`: the verse the audience starts on (resume from bookmark, US-026-AC3), when given.
 *
 * `pageCount` is an upper bound (every page shows at least one word), so the presenting reducer
 * never stops a step short of the real last page; the host runtime (`QuranRuntime`) keeps the
 * page on the real pages (US-025-AC3).
 */
import type { VerseRef } from "../config/schema";
import type { LiveContent, QuranPayload, QuranVerse } from "../presenting/types";
import type { QuranData, Verse } from "./loader";

export type TextMode = QuranPayload["textMode"];

/** Scale a Send starts at, percent (the limits are in `src/presenting/limits.ts`). */
export const QURAN_DEFAULT_SCALE = 100;

export interface SurahNames {
  tname: string;
  name: string;
}

export interface QuranLivePayload extends QuranPayload {
  names: Record<string, SurahNames>;
  seq: number;
  startAt?: VerseRef;
}

let sends = 0;

/** Words in a string: one more than its spaces (a page always holds at least one). */
function words(text: string | undefined): number {
  if (!text) return 0;
  let n = 1;
  for (let at = text.indexOf(" "); at !== -1; at = text.indexOf(" ", at + 1)) n++;
  return n;
}

/** An upper bound on the number of pages `verses` can take, whatever the size and scale. */
export function pageBound(verses: QuranVerse[]): number {
  let n = 1;
  for (const v of verses) n += words(v.arabic) + words(v.translation);
  return n;
}

export function quranContent(q: QuranData, verses: Verse[], textMode: TextMode, title: string, startAt?: VerseRef): LiveContent {
  const list: QuranVerse[] = verses.map((v) =>
    textMode === "ar+tr" ? { surah: v.surah, ayah: v.ayah, arabic: v.arabic, translation: v.translation } : { surah: v.surah, ayah: v.ayah, arabic: v.arabic },
  );
  const names: Record<string, SurahNames> = {};
  for (const v of verses) {
    const meta = q.surahs[v.surah - 1];
    names[String(v.surah)] = { tname: meta.tname, name: meta.name };
  }
  const payload: QuranLivePayload = {
    verses: list,
    textMode,
    scale: QURAN_DEFAULT_SCALE,
    page: 0,
    pageCount: pageBound(list),
    names,
    seq: ++sends,
    ...(startAt ? { startAt: { surah: startAt.surah, ayah: startAt.ayah } } : {}),
  };
  return { kind: "quran", title, payload };
}

/** The extra fields of a payload that came from anywhere, checked (missing ones are absent). */
export function payloadExtras(payload: QuranPayload): { names: Record<string, SurahNames>; seq: number | null; startAt: VerseRef | null } {
  const p = payload as Partial<QuranLivePayload>;
  const names: Record<string, SurahNames> = {};
  if (p.names && typeof p.names === "object") {
    for (const [k, v] of Object.entries(p.names)) {
      if (v && typeof v.tname === "string" && typeof v.name === "string") names[k] = { tname: v.tname, name: v.name };
    }
  }
  const seq = typeof p.seq === "number" ? p.seq : null;
  const s = p.startAt;
  const startAt = s && Number.isInteger(s.surah) && Number.isInteger(s.ayah) ? { surah: s.surah, ayah: s.ayah } : null;
  return { names, seq, startAt };
}
