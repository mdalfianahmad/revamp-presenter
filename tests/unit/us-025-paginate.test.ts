// US-025: packing, shrinking and cutting of verse blocks, checked with a measurer whose heights
// are known exactly. The real layout at the four sizes in both engines is in
// tests/browser/us-025-paging.spec.ts.
import { describe, expect, test } from "vitest";
import { QURAN_SCALE } from "../../src/presenting/limits";
import type { QuranVerse } from "../../src/presenting/types";
import { paginate, type Scheduler } from "../../src/quran/paginate";
import type { Page } from "../../src/quran/layout";
import { juzVerses } from "../../src/quran/juz";
import { realQuran } from "./helpers/quran-data";
import { fakeHeight, fakeMeasurer, noYield } from "./helpers/fake-measurer";

const q = realQuran();
const asPayload = (surah: number, tr = true): QuranVerse[] =>
  q.bySurah[surah - 1].map((v) => (tr ? { surah: v.surah, ayah: v.ayah, arabic: v.arabic, translation: v.translation } : { surah: v.surah, ayah: v.ayah, arabic: v.arabic }));

/** Every verse's Arabic as shown across the pages: basmalah and pieces joined with one space. */
function arabicShown(pages: Page[]): Map<string, string> {
  const out = new Map<string, string[]>();
  for (const p of pages) {
    for (const it of p.items) {
      const k = `${it.ref.surah}:${it.ref.ayah}`;
      const parts = out.get(k) ?? [];
      if (it.basmalah !== undefined) parts.push(it.basmalah);
      if (it.arabic !== undefined) parts.push(it.arabic);
      out.set(k, parts);
    }
  }
  return new Map([...out].map(([k, v]) => [k, v.join(" ")]));
}

function englishShown(pages: Page[], ref: string): string {
  return pages
    .flatMap((p) => p.items)
    .filter((it) => `${it.ref.surah}:${it.ref.ayah}` === ref && it.translation !== undefined)
    .map((it) => it.translation)
    .join(" ");
}

describe("US-025 paginate", () => {
  test("US-025-AC1: verses are packed in order into pages of whole verses that never overflow the page height", async () => {
    const H = 2000;
    const verses = asPayload(18);
    const pages = await paginate({ verses, textMode: "ar+tr", scale: 100 }, fakeMeasurer(H), noYield);
    const flat = pages.flatMap((p) => p.items);
    // In order, each verse exactly once, whole (no piece) at the page scale.
    expect(flat.map((it) => `${it.ref.surah}:${it.ref.ayah}`)).toEqual(verses.map((v) => `${v.surah}:${v.ayah}`));
    expect(flat.every((it) => it.piece === undefined && it.scale === 100)).toBe(true);
    for (const p of pages) expect(p.items.reduce((s, it) => s + fakeHeight(it), 0)).toBeLessThanOrEqual(H);
    // Greedy: the next page's first verse would not have fitted on the page before.
    for (let i = 1; i < pages.length; i++) {
      const used = pages[i - 1].items.reduce((s, it) => s + fakeHeight(it), 0);
      expect(used + fakeHeight(pages[i].items[0])).toBeGreaterThan(H);
    }
    expect(pages.length).toBeGreaterThan(5);
  });

  test("US-025-AC5: a verse too tall at the page scale is shown alone at the first lower scale that fits, not below 60", async () => {
    const v = asPayload(2)[281]; // 2:282
    const full = fakeHeight({ ref: v, scale: 100, arabic: v.arabic, translation: v.translation });
    // Fits at 70 % but not at 80 %.
    const H = Math.ceil((full * 70) / 100);
    const pages = await paginate({ verses: [asPayload(2)[280], v, asPayload(2)[282]], textMode: "ar+tr", scale: 100 }, fakeMeasurer(H), noYield);
    const alone = pages.find((p) => p.items.some((it) => it.ref.ayah === 282))!;
    expect(alone.items).toHaveLength(1);
    expect(alone.items[0].scale).toBe(70);
    expect(alone.items[0].piece).toBeUndefined();
    expect(alone.items[0].arabic).toBe(v.arabic);
    // Never below the minimum.
    expect(QURAN_SCALE.min).toBe(60);
  });

  test("US-025-AC5: a verse too tall even at 60 percent continues on the next pages, cut only at spaces, every word once and in order", async () => {
    const v = asPayload(2)[281];
    const H = 600;
    const pages = await paginate({ verses: [v], textMode: "ar+tr", scale: 100 }, fakeMeasurer(H), noYield);
    expect(pages.length).toBeGreaterThan(1);
    for (const [i, p] of pages.entries()) {
      expect(p.items).toHaveLength(1);
      expect(p.items[0].piece).toBe(i);
      expect(p.items[0].scale).toBe(QURAN_SCALE.min);
      expect(fakeHeight(p.items[0])).toBeLessThanOrEqual(H);
    }
    // Joined with single spaces, the pieces are the stored strings exactly.
    expect(arabicShown(pages).get("2:282")).toBe(v.arabic);
    expect(englishShown(pages, "2:282")).toBe(v.translation);
    // Every piece starts and ends at a word boundary of the stored text.
    const words = v.arabic.split(" ");
    const pieceWords = pages.flatMap((p) => (p.items[0].arabic ?? "").split(" ").filter((w) => w !== ""));
    expect(pieceWords).toEqual(words);
  });

  test("US-025-AC6: for surahs 2, 18, 36 and 67 the Arabic shown across all pages, in order, reproduces every stored verse", async () => {
    for (const surah of [2, 18, 36, 67]) {
      for (const [H, tr] of [[700, true], [350, false], [5000, true]] as const) {
        const verses = asPayload(surah, tr);
        const pages = await paginate({ verses, textMode: tr ? "ar+tr" : "ar", scale: 100 }, fakeMeasurer(H), noYield);
        const shown = arabicShown(pages);
        expect([...shown.keys()], `surah ${surah} at ${H}`).toEqual(verses.map((v) => `${v.surah}:${v.ayah}`));
        for (const v of verses) expect(shown.get(`${v.surah}:${v.ayah}`), `${v.surah}:${v.ayah} at ${H}`).toBe(v.arabic);
      }
    }
  });

  test("US-025-AC7: work is cut into slices; the paginator yields to the event loop whenever a slice reaches its limit", async () => {
    let t = 0;
    let yields = 0;
    let longest = 0;
    let sliceStart = 0;
    const measurer = fakeMeasurer(1500);
    const heights = measurer.heights.bind(measurer);
    // Every layout pass costs 15 ms on the fake clock.
    measurer.heights = (items) => {
      t += 15;
      longest = Math.max(longest, t - sliceStart);
      return heights(items);
    };
    const sched: Scheduler = {
      now: () => t,
      yieldTurn: async () => {
        yields++;
        sliceStart = t;
      },
      sliceMs: 40,
    };
    const verses = juzVerses(q, 1).map((v) => ({ surah: v.surah, ayah: v.ayah, arabic: v.arabic, translation: v.translation }));
    await paginate({ verses, textMode: "ar+tr", scale: 100 }, measurer, sched);
    expect(yields).toBeGreaterThanOrEqual(3);
    // No slice runs past its limit by more than one layout pass.
    expect(longest).toBeLessThan(40 + 15);
  });

  test("US-025-AC7: a pagination stops at its next turn once it is no longer wanted", async () => {
    let cancelled = false;
    const sched: Scheduler = { now: () => 1000, yieldTurn: async () => void (cancelled = true), sliceMs: 0, cancelled: () => cancelled };
    await expect(paginate({ verses: asPayload(2), textMode: "ar+tr", scale: 100 }, fakeMeasurer(1000), sched)).rejects.toThrow("cancelled");
  });
});
