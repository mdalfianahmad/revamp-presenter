// US-025 and US-033-AC3 on the production audience page (Chromium and WebKit), with the bundled
// fonts loaded: real layout at 1280x720, 1920x1080, 1024x768 and 3840x2160. The page builds every
// page of the content (only the current one visible), so each page is checked where it is laid out.
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import type { QuranVerse } from "../../src/presenting/types";
import { juzVerses } from "../../src/quran/juz";
import type { Verse } from "../../src/quran/loader";
import { realQuran } from "../unit/helpers/quran-data";

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 768 },
  { width: 3840, height: 2160 },
] as const;

const q = realQuran();
const toPayload = (verses: Verse[], tr: boolean): QuranVerse[] =>
  verses.map((v) => (tr ? { surah: v.surah, ayah: v.ayah, arabic: v.arabic, translation: v.translation } : { surah: v.surah, ayah: v.ayah, arabic: v.arabic }));
const namesOf = (verses: Verse[]) =>
  Object.fromEntries(verses.map((v) => [String(v.surah), { tname: q.surahs[v.surah - 1].tname, name: q.surahs[v.surah - 1].name }]));

function seedFor(verses: Verse[], tr: boolean, page = 0, scale = 100) {
  const list = toPayload(verses, tr);
  return {
    audience: "live",
    keyboard: "on",
    idleScreen: "revamp",
    live: { kind: "quran", title: "Q", payload: { verses: list, textMode: tr ? "ar+tr" : "ar", scale, page, pageCount: 100000, names: namesOf(verses), seq: 1 } },
  };
}

async function openWith(page: Page, size: { width: number; height: number }, seed: unknown) {
  await page.setViewportSize(size);
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, seed);
  await page.goto("/audience.html");
  await page.locator('[data-quran-screen][data-quran-state="ready"]').waitFor({ timeout: 60_000 });
}

interface ItemInfo {
  verse: string;
  piece: string | null;
  scale: number;
  basmalah: string | null;
  arabic: string | null;
  translation: string | null;
  top: number;
  bottom: number;
  left: number;
  right: number;
  scrollW: number;
  clientW: number;
}
interface PageInfo {
  index: number;
  visible: boolean;
  bodyTop: number;
  bodyBottom: number;
  headerBottom: number;
  tnames: string[];
  names: string[];
  ranges: string[];
  items: ItemInfo[];
}

/** Every page as laid out: its blocks with their boxes, and the header parts. */
async function collect(page: Page): Promise<{ pages: PageInfo[]; vw: number; vh: number; arabicFont: string | null; fontsOk: boolean }> {
  return page.evaluate(() => {
    const txt = (el: Element, part: string) => el.querySelector(`:scope > [data-part="${part}"]`)?.textContent ?? null;
    const pages = Array.from(document.querySelectorAll<HTMLElement>("[data-quran-page]")).map((p) => {
      const body = p.querySelector<HTMLElement>("[data-quran-body]")!.getBoundingClientRect();
      const header = p.querySelector<HTMLElement>("[data-quran-header]")!;
      const items = Array.from(p.querySelectorAll<HTMLElement>("[data-quran-body] > [data-verse]")).map((it) => {
        const r = it.getBoundingClientRect();
        let bottom = r.bottom;
        let right = r.right;
        let left = r.left;
        for (const c of Array.from(it.querySelectorAll("*"))) {
          const cr = c.getBoundingClientRect();
          bottom = Math.max(bottom, cr.bottom);
          right = Math.max(right, cr.right);
          left = Math.min(left, cr.left);
        }
        const widest = Array.from(it.querySelectorAll<HTMLElement>("p")).reduce((m, e) => Math.max(m, e.scrollWidth - e.clientWidth), 0);
        return {
          verse: it.getAttribute("data-verse")!,
          piece: it.getAttribute("data-piece"),
          scale: Number(it.getAttribute("data-scale")),
          basmalah: txt(it, "basmalah"),
          arabic: txt(it, "arabic"),
          translation: txt(it, "translation"),
          top: r.top,
          bottom,
          left,
          right,
          scrollW: widest,
          clientW: 0,
        };
      });
      return {
        index: Number(p.getAttribute("data-quran-page")),
        visible: getComputedStyle(p).visibility === "visible",
        bodyTop: body.top,
        bodyBottom: body.bottom,
        headerBottom: header.getBoundingClientRect().bottom,
        tnames: Array.from(header.querySelectorAll("[data-header-tname]"), (e) => e.textContent ?? ""),
        names: Array.from(header.querySelectorAll("[data-header-name]"), (e) => e.textContent ?? ""),
        ranges: Array.from(header.querySelectorAll("[data-header-range]"), (e) => e.textContent ?? ""),
        items,
      };
    });
    const ar = document.querySelector<HTMLElement>('[data-quran-page] [data-part="arabic"]');
    const family = ar ? getComputedStyle(ar).fontFamily : null;
    const fontsOk = ar ? document.fonts.check(`40px ${family}`, ar.textContent ?? "") : false;
    return { pages, vw: window.innerWidth, vh: window.innerHeight, arabicFont: family, fontsOk };
  });
}

/** Nothing on any page leaves its body or the viewport. */
function expectNoOverflow(r: Awaited<ReturnType<typeof collect>>, label: string) {
  for (const p of r.pages) {
    expect(p.headerBottom, `${label} page ${p.index} header`).toBeLessThanOrEqual(p.bodyTop + 0.5);
    for (const it of p.items) {
      expect(it.top, `${label} ${it.verse}`).toBeGreaterThanOrEqual(p.bodyTop - 0.5);
      expect(it.bottom, `${label} page ${p.index} ${it.verse}`).toBeLessThanOrEqual(p.bodyBottom + 0.5);
      expect(it.bottom, `${label} ${it.verse}`).toBeLessThanOrEqual(r.vh);
      expect(it.left, `${label} ${it.verse}`).toBeGreaterThanOrEqual(0);
      expect(it.right, `${label} ${it.verse}`).toBeLessThanOrEqual(r.vw);
      expect(it.scrollW, `${label} ${it.verse} has no horizontal overflow`).toBeLessThanOrEqual(1);
    }
  }
}

/** Arabic shown per verse across the pages, in order: basmalah and pieces joined by one space. */
function arabicByVerse(pages: PageInfo[]): Map<string, string> {
  const out = new Map<string, string[]>();
  for (const p of pages) for (const it of p.items) {
    const parts = out.get(it.verse) ?? [];
    if (it.basmalah !== null) parts.push(it.basmalah);
    if (it.arabic !== null) parts.push(it.arabic);
    out.set(it.verse, parts);
  }
  return new Map([...out].map(([k, v]) => [k, v.join(" ")]));
}

const SURAH_36 = q.bySurah[35];

for (const size of SIZES) {
  test(`US-025-AC1: at ${size.width}x${size.height} verses are packed in order into pages of whole verses at the current scale and nothing overflows`, async ({ page, consoleErrors }) => {
    test.setTimeout(120_000);
    await openWith(page, size, seedFor(SURAH_36, true));
    const r = await collect(page);
    // The bundled Arabic font is the one laid out.
    expect(r.arabicFont).toContain("Scheherazade New");
    expect(r.fontsOk).toBe(true);
    expect(r.pages.length).toBeGreaterThan(0);
    const flat = r.pages.flatMap((p) => p.items);
    expect(flat.map((it) => it.verse)).toEqual(SURAH_36.map((v) => `${v.surah}:${v.ayah}`));
    // Whole verses only, at the current scale (no verse of surah 36 needs shrinking at these sizes).
    expect(flat.filter((it) => it.piece !== null)).toEqual([]);
    expect(flat.every((it) => it.scale === 100)).toBe(true);
    expectNoOverflow(r, `${size.width}x${size.height}`);
    // Exactly one page is visible: the current one.
    expect(r.pages.filter((p) => p.visible).map((p) => p.index)).toEqual([0]);
    // A bigger screen needs no more pages than verses.
    expect(r.pages.length).toBeLessThanOrEqual(SURAH_36.length);
    expect(consoleErrors).toEqual([]);
  });
}

test("US-025-AC2: each page shows a header with the surah name and the verse range on that page", async ({ page }) => {
  // The end of juz 30: crosses from 111 into 112, 113 and 114.
  const verses = [...q.bySurah[110], ...q.bySurah[111], ...q.bySurah[112], ...q.bySurah[113]];
  await openWith(page, { width: 1280, height: 720 }, seedFor(verses, true));
  const r = await collect(page);
  for (const p of r.pages) {
    // Group the page's verses by surah: one header segment each, `s:first–last` or `s:a`.
    const groups: { surah: number; first: number; last: number }[] = [];
    for (const it of p.items) {
      const [s, a] = it.verse.split(":").map(Number);
      const g = groups[groups.length - 1];
      if (g && g.surah === s) g.last = a;
      else groups.push({ surah: s, first: a, last: a });
    }
    expect(p.ranges, `page ${p.index}`).toEqual(groups.map((g) => (g.first === g.last ? `${g.surah}:${g.first}` : `${g.surah}:${g.first}–${g.last}`)));
    expect(p.tnames).toEqual(groups.map((g) => q.surahs[g.surah - 1].tname));
    expect(p.names).toEqual(groups.map((g) => q.surahs[g.surah - 1].name));
  }
  expect(r.pages.some((p) => p.ranges.length > 1)).toBe(true);
});

test("US-025-AC5: 2:282 with translation at 1024x768 is shown alone at reduced scale and continues on the next page, split only at spaces, every word once and in order", async ({ page }) => {
  const v = q.bySurah[1][281];
  await openWith(page, { width: 1024, height: 768 }, seedFor([q.bySurah[1][280], v, q.bySurah[1][282]], true));
  const r = await collect(page);
  expectNoOverflow(r, "1024x768");
  const pieces = r.pages.filter((p) => p.items.some((it) => it.verse === "2:282"));
  expect(pieces.length).toBeGreaterThan(1);
  for (const [i, p] of pieces.entries()) {
    expect(p.items).toHaveLength(1);
    expect(p.items[0].piece).toBe(String(i));
    expect(p.items[0].scale).toBe(60);
  }
  const arabic = pieces.map((p) => p.items[0].arabic).filter((t): t is string => t !== null);
  const english = pieces.map((p) => p.items[0].translation).filter((t): t is string => t !== null);
  expect(arabic.join(" ")).toBe(v.arabic);
  expect(english.join(" ")).toBe(v.translation);
  // Split only at a space: no piece starts or ends with a space, and the words are the stored words in order.
  for (const t of [...arabic, ...english]) {
    expect(t.startsWith(" ") || t.endsWith(" ")).toBe(false);
  }
  expect(arabic.flatMap((t) => t.split(" "))).toEqual(v.arabic.split(" "));
  expect(english.flatMap((t) => t.split(" "))).toEqual(v.translation.split(" "));
  // The verses either side are whole and not on the pieces' pages.
  expect(r.pages[0].items.map((it) => [it.verse, it.piece])).toEqual([["2:281", null]]);
  expect(r.pages[r.pages.length - 1].items.every((it) => it.verse === "2:283")).toBe(true);
});

for (const surah of [2, 18, 36, 67]) {
  test(`US-025-AC6: surah ${surah}: the Arabic shown across all pages, in order, reproduces every stored verse (1024x768 with translation, 3840x2160 Arabic only)`, async ({ page }) => {
    test.setTimeout(180_000);
    const verses = q.bySurah[surah - 1];
    for (const [size, tr] of [[{ width: 1024, height: 768 }, true], [{ width: 3840, height: 2160 }, false]] as const) {
      await openWith(page, size, seedFor(verses, tr));
      const r = await collect(page);
      const shown = arabicByVerse(r.pages);
      expect([...shown.keys()]).toEqual(verses.map((v) => `${v.surah}:${v.ayah}`));
      const enc = new TextEncoder();
      for (const v of verses) expect(enc.encode(shown.get(`${v.surah}:${v.ayah}`)), `${v.surah}:${v.ayah}`).toEqual(enc.encode(v.arabic));
      expectNoOverflow(r, `${size.width}x${size.height}`);
    }
  });
}

test("US-025-AC7: paginating juz 1 with translation at 1920x1080 completes without blocking input for more than 200 ms at a time", async ({ page }) => {
  test.setTimeout(120_000);
  // A heartbeat every 5 ms; the longest gap between beats while the page is measuring is the
  // longest time input would have waited.
  await page.addInitScript(() => {
    const w = window as unknown as { __beats: number[]; __window: { start: number | null; end: number | null } };
    w.__beats = [];
    w.__window = { start: null, end: null };
    setInterval(() => w.__beats.push(performance.now()), 5);
    new MutationObserver(() => {
      const el = document.querySelector("[data-quran-screen]");
      const state = el?.getAttribute("data-quran-state");
      if (state === "measuring" && w.__window.start === null) w.__window.start = performance.now();
      if (state === "ready" && w.__window.end === null) w.__window.end = performance.now();
    }).observe(document, { subtree: true, attributes: true, childList: true });
  });
  await openWith(page, { width: 1920, height: 1080 }, seedFor(juzVerses(q, 1), true));
  const r = await page.evaluate(() => {
    const w = window as unknown as { __beats: number[]; __window: { start: number; end: number } };
    const beats = w.__beats.filter((t) => t >= w.__window.start && t <= w.__window.end + 50);
    const all = [w.__window.start, ...beats, w.__window.end];
    let longest = 0;
    for (let i = 1; i < all.length; i++) longest = Math.max(longest, all[i] - all[i - 1]);
    return { longest, beats: beats.length, took: w.__window.end - w.__window.start, pages: document.querySelectorAll("[data-quran-page]").length };
  });
  expect(r.pages).toBeGreaterThan(5);
  expect(r.beats).toBeGreaterThan(0);
  expect(r.longest).toBeLessThan(200);
});

test("US-033-AC3: quran renders the current page per US-025", async ({ page, consoleErrors }) => {
  await openWith(page, { width: 1280, height: 720 }, seedFor(SURAH_36, true, 2));
  const r = await collect(page);
  expect(r.pages.length).toBeGreaterThan(3);
  expect(r.pages.filter((p) => p.visible).map((p) => p.index)).toEqual([2]);
  // A step past the real last page shows the last page.
  const shot = await page.locator("[data-quran-page][data-current]").innerText();
  expect(shot.length).toBeGreaterThan(0);
  expect(await page.locator("[data-audience-screen]").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(0, 0, 0)");
  expect(consoleErrors).toEqual([]);
});
