/**
 * Fixture views for the tablet page's browser tests (US-052): one of each content kind, idle with
 * each `idle.screen` value, and black, as the host publishes them to the audience window. The same
 * object is seeded into the audience page (in-memory bridge) and published to the tablet server,
 * so the two pages are given exactly the same view. Pure data and helpers: no test runs here.
 */
import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { decodePng, solidPngDataUrl, type Decoded } from "./png";
import { juzVerses } from "../../src/quran/juz";
import { realQuran } from "../unit/helpers/quran-data";
import type { Stage } from "./tablet";

export const STAGE_HD: Stage = { width: 1920, height: 1080 };
export const STAGE_SMALL: Stage = { width: 1280, height: 720 };

export const png = (n: number) => solidPngDataUrl(640, 360, [(40 * n) % 256, (90 + 50 * n) % 256, (200 - 30 * n + 256) % 256]);
/** The id the server gives an image: lowercase hex SHA-256 of its bytes. */
export const assetId = (dataUrl: string) => createHash("sha256").update(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64")).digest("hex");

const wrap = (live: unknown, audience = "live", idleScreen = "revamp") => ({ audience, live, keyboard: "on", idleScreen });

export const ARABIC_TEXT = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

const quran = realQuran();
const verses = juzVerses(quran, 1).slice(0, 19);
const quranLive = (page: number, scale = 120) => ({
  kind: "quran",
  title: "Q",
  payload: {
    verses: verses.map((v) => ({ surah: v.surah, ayah: v.ayah, arabic: v.arabic, translation: v.translation })),
    textMode: "ar+tr",
    scale,
    page,
    pageCount: 100000,
    names: Object.fromEntries(verses.map((v) => [String(v.surah), { tname: quran.surahs[v.surah - 1].tname, name: quran.surahs[v.surah - 1].name }])),
    seq: 1,
  },
});

const textLive = {
  kind: "text",
  title: "T",
  payload: { html: `<h2>Doa before studying</h2><p lang="ar" dir="rtl">${ARABIC_TEXT}</p><p>O Allah, benefit me with what You have taught me, and teach me what will benefit me.</p>`, zoom: 140, scroll: 0 },
};

/** The cached copies are what a slide draws (`sources`); `images` are the addresses on the web. */
export const slidesView = (index: number, n = 5) =>
  wrap({
    kind: "slides",
    title: "S",
    payload: { images: Array.from({ length: n }, (_, i) => `https://example.invalid/slide-${i}.png`), sources: Array.from({ length: n }, (_, i) => png(i + 1)), index },
  });
export const pdfView = (page: number, n = 4) =>
  wrap({ kind: "pdf", title: "P", payload: { slot: "remind", pageCount: n, page, pages: Array.from({ length: n }, (_, i) => png(i + 11)) } });
export const imageView = () => wrap({ kind: "image", title: "I", payload: { png: png(7) } });
export const textView = () => wrap(textLive);
export const quranView = (page = 0, scale = 120) => wrap(quranLive(page, scale));
export const blackView = () => wrap(textLive, "black");
export const idleView = (idleScreen: string) => ({ audience: "idle", live: null, keyboard: "on", idleScreen });

/** One of each content kind, idle with each idle.screen value, and black (US-052-AC1). */
export const ALL_VIEWS: Record<string, unknown> = {
  slides: slidesView(1),
  pdf: pdfView(2),
  image: imageView(),
  text: textView(),
  quran: quranView(0),
  black: blackView(),
  "idle none": idleView("none"),
  "idle revamp": idleView("revamp"),
  "idle relite": idleView("relite"),
  "idle btb": idleView("btb"),
};

/** Wait until a page that shows `view` has drawn it: its screen, its images, its fonts, its Quran pages. */
export async function settled(page: Page, view: unknown) {
  const v = view as { audience: string; live: { kind: string } | null };
  const screen = v.audience === "live" ? `[data-audience-screen="live"][data-audience-kind="${v.live!.kind}"]` : `[data-audience-screen="${v.audience}"]`;
  await page.locator(screen).waitFor({ timeout: 30_000 });
  if (v.live?.kind === "quran" && v.audience === "live") await page.locator('[data-quran-screen][data-quran-state="ready"]').waitFor({ timeout: 60_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = () => r(null); }))));
    // Decoded and painted: a screenshot taken now shows the pictures.
    await Promise.all(Array.from(document.images, (img) => img.decode().catch(() => undefined)));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/** The audience page, in a window of the stage's size, given `view` by the in-memory bridge. */
export async function openAudience(page: Page, stage: Stage, view: unknown) {
  await page.setViewportSize(stage);
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, view);
  await page.goto("/audience.html");
  await settled(page, view);
}

/** How many pixels differ between two screenshots of the same size. */
export function differingPixels(a: Buffer, b: Buffer): { differing: number; total: number } {
  const [x, y]: Decoded[] = [decodePng(a), decodePng(b)];
  if (x.width !== y.width || x.height !== y.height) throw new Error(`screenshots differ in size: ${x.width}x${x.height} and ${y.width}x${y.height}`);
  let differing = 0;
  for (let j = 0; j < x.height; j++) {
    for (let i = 0; i < x.width; i++) {
      const [p, q] = [x.pixel(i, j), y.pixel(i, j)];
      if (p[0] !== q[0] || p[1] !== q[1] || p[2] !== q[2]) differing++;
    }
  }
  return { differing, total: x.width * x.height };
}

/** The words of the page's current Quran page with where each sits in the stage's own pixels (undoing the scale). */
export async function quranWords(page: Page) {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>("[data-remote-stage]") ?? document.querySelector<HTMLElement>("[data-audience-root]")!;
    const box = stage.getBoundingClientRect();
    const scale = box.width / (stage.offsetWidth || box.width);
    const current = document.querySelector<HTMLElement>("[data-quran-page][data-current]")!;
    const verseKeys = Array.from(current.querySelectorAll("[data-verse]"), (e) => `${e.getAttribute("data-verse")}#${e.getAttribute("data-piece") ?? ""}`);
    const words: { text: string; x: number; y: number; h: number; size: number }[] = [];
    const walker = document.createTreeWalker(current, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const data = (node as Text).data;
      const size = parseFloat(getComputedStyle((node as Text).parentElement!).fontSize);
      for (const m of data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, m.index!);
        range.setEnd(node, m.index! + m[0].length);
        const r = range.getBoundingClientRect();
        words.push({ text: m[0], x: (r.left - box.left) / scale, y: (r.top - box.top) / scale, h: r.height / scale, size });
      }
    }
    return { verseKeys, words, current: current.getAttribute("data-quran-page") };
  });
}

/** The line each word is on (words within 40% of the font size of each other's top share a line). */
export function lineIndexes(words: { y: number; size: number }[]): number[] {
  const tops: number[] = [];
  return words.map((w) => {
    let i = tops.findIndex((t) => Math.abs(t - w.y) < 0.4 * w.size);
    if (i < 0) i = tops.push(w.y) - 1;
    return i;
  });
}
