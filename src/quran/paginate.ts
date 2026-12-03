/**
 * Pages of verses for the audience screen (US-025). Decided fork: every block is measured in a
 * hidden container at the audience size (the same DOM builder the page uses), then packed in
 * order, greedily, whole verses only. Work is chunked: the paginator gives the event loop a turn
 * whenever a slice of work has run for `sliceMs`, so input is never blocked for long (AC7).
 *
 * - A verse that does not fit alone at the page scale is shown alone at the first lower scale
 *   (steps of `QURAN_SCALE.step`, down to `QURAN_SCALE.min`) at which it fits (AC5).
 * - If it does not fit even at the minimum, it is cut into pieces at single spaces, each piece
 *   alone on a page at the minimum scale. A piece is a slice of the stored string between two
 *   spaces, so the pieces joined with one space are the stored string exactly (AC5, AC6).
 * - Verse 1 of a surah carries its basmalah line (US-024); a verse that crosses into a new surah
 *   carries that surah's heading.
 *
 * Text is sliced by index at a space only; never trimmed, normalised or matched (PRD "Text rule").
 */
import type { VerseRef } from "../config/schema";
import { QURAN_SCALE } from "../presenting/limits";
import type { QuranVerse } from "../presenting/types";
import { splitBasmalah } from "./basmalah";
import type { Page, PageItem, Size } from "./layout";
import type { SurahNames, TextMode } from "./payload";

/** Heights of blocks laid out at one audience size, in one layout pass. */
export interface Measurer {
  /** Height a page has for verses. */
  readonly bodyHeight: number;
  heights(items: PageItem[]): number[];
  dispose(): void;
}

/** Makes a measurer for an audience size, once the fonts it needs are loaded. */
export type MeasurerFactory = (size: Size) => Promise<Measurer>;

export interface Scheduler {
  /** Milliseconds from any fixed origin (an injected clock; tests pass a fake). */
  now(): number;
  /** Gives the event loop a turn. */
  yieldTurn(): Promise<void>;
  /** Longest run of work between turns. */
  sliceMs: number;
  /** Set when the result is no longer wanted; the paginator stops at its next turn. */
  cancelled?: () => boolean;
}

export interface PaginateInput {
  verses: QuranVerse[];
  textMode: TextMode;
  scale: number;
  names?: Record<string, SurahNames>;
}

export class PaginationCancelled extends Error {
  constructor() {
    super("pagination cancelled");
  }
}

/** Verses measured per layout pass. */
const CHUNK = 16;

/** Space positions in a string, in order (no regex: the text is only indexed). */
function spaces(text: string): number[] {
  const at: number[] = [];
  for (let i = text.indexOf(" "); i !== -1; i = text.indexOf(" ", i + 1)) at.push(i);
  return at;
}

/** Words of `text` from word `a` up to but not including word `b`: a slice between spaces. */
function slice(text: string, cuts: number[], a: number, b: number): string {
  const start = a === 0 ? 0 : cuts[a - 1] + 1;
  const end = b > cuts.length ? text.length : cuts[b - 1];
  return text.slice(start, end);
}

/** The whole-verse block of one verse at a scale. */
function verseItem(v: QuranVerse, scale: number, textMode: TextMode, heading: SurahNames | undefined): PageItem {
  const item: PageItem = { ref: { surah: v.surah, ayah: v.ayah }, scale };
  if (heading) item.heading = heading;
  const split = splitBasmalah(v);
  if (split) {
    item.basmalah = split.basmalah;
    item.arabic = split.rest;
  } else {
    item.arabic = v.arabic;
  }
  if (textMode === "ar+tr" && v.translation !== undefined) item.translation = v.translation;
  return item;
}

/** A piece of a verse: words [a, b) of the verse's tokens (Arabic words, then English words). */
function pieceItem(whole: PageItem, piece: number, arabic: { text: string; cuts: number[] } | null, english: { text: string; cuts: number[] } | null, a: number, b: number): PageItem {
  const nAr = arabic ? arabic.cuts.length + 1 : 0;
  const item: PageItem = { ref: whole.ref, scale: whole.scale, piece };
  if (piece === 0) {
    if (whole.heading) item.heading = whole.heading;
    if (whole.basmalah !== undefined) item.basmalah = whole.basmalah;
  }
  if (arabic && a < nAr) item.arabic = slice(arabic.text, arabic.cuts, a, Math.min(b, nAr));
  if (english && b > nAr) item.translation = slice(english.text, english.cuts, Math.max(0, a - nAr), b - nAr);
  return item;
}

export async function paginate(input: PaginateInput, measurer: Measurer, sched: Scheduler): Promise<Page[]> {
  const H = measurer.bodyHeight;
  let sliceStart = sched.now();
  const turn = async () => {
    if (sched.now() - sliceStart >= sched.sliceMs) {
      await sched.yieldTurn();
      if (sched.cancelled?.()) throw new PaginationCancelled();
      sliceStart = sched.now();
    }
  };
  const measure = async (items: PageItem[]) => {
    const h = measurer.heights(items);
    await turn();
    return h;
  };
  const fits = (h: number) => h <= H;

  const items: PageItem[] = input.verses.map((v, i) => {
    const prev = input.verses[i - 1];
    const heading = prev && prev.surah !== v.surah ? input.names?.[String(v.surah)] : undefined;
    return verseItem(v, input.scale, input.textMode, heading);
  });

  const pages: Page[] = [];
  let current: PageItem[] = [];
  let used = 0;
  const close = () => {
    if (current.length > 0) pages.push({ items: current });
    current = [];
    used = 0;
  };

  for (let at = 0; at < items.length; at += CHUNK) {
    const chunk = items.slice(at, at + CHUNK);
    const heights = await measure(chunk);
    for (let i = 0; i < chunk.length; i++) {
      const item = chunk[i];
      const h = heights[i];
      if (fits(used + h)) {
        current.push(item);
        used += h;
        continue;
      }
      close();
      if (fits(h)) {
        current.push(item);
        used = h;
        continue;
      }
      // Alone and still too tall: lower the scale, then cut at spaces.
      const alone = await shrink(item, input.scale, measure, fits);
      if (alone) {
        pages.push({ items: [alone] });
        continue;
      }
      for (const piece of await cut({ ...item, scale: QURAN_SCALE.min }, measure, fits)) pages.push({ items: [piece] });
    }
  }
  close();
  if (pages.length === 0) pages.push({ items: [] });
  return pages;
}

async function shrink(item: PageItem, from: number, measure: (items: PageItem[]) => Promise<number[]>, fits: (h: number) => boolean): Promise<PageItem | null> {
  for (let scale = from - QURAN_SCALE.step; scale >= QURAN_SCALE.min; scale -= QURAN_SCALE.step) {
    const candidate = { ...item, scale };
    const [h] = await measure([candidate]);
    if (fits(h)) return candidate;
  }
  return null;
}

/** Pieces of a verse at its scale, each the longest run of words that fits (at least one word). */
async function cut(whole: PageItem, measure: (items: PageItem[]) => Promise<number[]>, fits: (h: number) => boolean): Promise<PageItem[]> {
  const arabic = whole.arabic !== undefined ? { text: whole.arabic, cuts: spaces(whole.arabic) } : null;
  const english = whole.translation !== undefined ? { text: whole.translation, cuts: spaces(whole.translation) } : null;
  const total = (arabic ? arabic.cuts.length + 1 : 0) + (english ? english.cuts.length + 1 : 0);
  const pieces: PageItem[] = [];
  let a = 0;
  while (a < total) {
    const index = pieces.length;
    // Longest b in (a, total] that fits; one word always goes, so every piece makes progress.
    let lo = a + 1;
    let hi = total;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const [h] = await measure([pieceItem(whole, index, arabic, english, a, mid)]);
      if (fits(h)) lo = mid;
      else hi = mid - 1;
    }
    pieces.push(pieceItem(whole, index, arabic, english, a, lo));
    a = lo;
  }
  return pieces;
}

/** The page holding a verse (its first piece), or -1. */
export function pageOf(pages: Page[], ref: VerseRef): number {
  return pages.findIndex((p) => p.items.some((it) => it.ref.surah === ref.surah && it.ref.ayah === ref.ayah));
}

/** The first verse of a page, or null for an empty page. */
export function firstVerse(pages: Page[], index: number): VerseRef | null {
  const it = pages[index]?.items[0];
  return it ? { surah: it.ref.surah, ayah: it.ref.ayah } : null;
}
