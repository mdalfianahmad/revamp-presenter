/**
 * How a Quran page is laid out on the audience screen (US-025, US-033-AC3) and the one DOM
 * builder for it. The paginator measures blocks built here, and the audience page shows blocks
 * built here, so what was measured is exactly what is shown.
 *
 * Sizes follow design/Audience.dc.html (1280x720: header 18 px, Arabic 40 px, English 28 px,
 * column 1080 px) as shares of the screen, times the scale percent. Text is set with
 * `textContent` only: never parsed as HTML, never changed (PRD "Text rule").
 */
import type { VerseRef } from "../config/schema";
import { AUDIENCE_TEXT_COLUMN_SHARE } from "../presenting/limits";
import type { SurahNames } from "./payload";
import { QURAN_STRINGS as S } from "./strings";

export interface Size {
  width: number;
  height: number;
}

/** One block on a page: a whole verse, or one piece of a verse split at spaces (US-025-AC5). */
export interface PageItem {
  ref: VerseRef;
  /** Scale this block is drawn at, percent (the page scale, or lower for a verse shown alone). */
  scale: number;
  /** Surah heading above the verse, where the content crosses into a new surah (US-021-AC6). */
  heading?: SurahNames;
  /** Basmalah line above verse 1 (US-024), never split. */
  basmalah?: string;
  /** Arabic of the verse, or of this piece; absent when the piece holds English only. */
  arabic?: string;
  /** English of the verse, or of this piece. */
  translation?: string;
  /** Piece number within a split verse (0-based); absent for a whole verse. */
  piece?: number;
}

export interface Page {
  items: PageItem[];
}

/** Shares of the screen height at 100 %; from the design (720 px tall). */
const SHARE = {
  header: 18 / 720,
  headerGap: 44 / 720,
  padY: 36 / 720,
  arabic: 40 / 720,
  english: 28 / 720,
  heading: 30 / 720,
  gap: 26 / 720,
  inner: 10 / 720,
} as const;

export const LINE_HEIGHT = { arabic: 1.6, english: 1.5, header: 1.4, heading: 1.3 } as const;

export interface Metrics {
  width: number;
  height: number;
  columnWidth: number;
  padY: number;
  headerPx: number;
  headerGap: number;
}

export function metricsFor(size: Size): Metrics {
  return {
    width: size.width,
    height: size.height,
    columnWidth: size.width * AUDIENCE_TEXT_COLUMN_SHARE,
    padY: size.height * SHARE.padY,
    headerPx: size.height * SHARE.header,
    headerGap: size.height * SHARE.headerGap,
  };
}

const px = (n: number) => `${n}px`;

/** One block, ready to measure or to show. */
export function buildItem(doc: Document, item: PageItem, m: Metrics): HTMLElement {
  const k = item.scale / 100;
  const block = doc.createElement("div");
  block.className = "quran-item";
  block.setAttribute("data-verse", `${item.ref.surah}:${item.ref.ayah}`);
  if (item.piece !== undefined) block.setAttribute("data-piece", String(item.piece));
  block.setAttribute("data-scale", String(item.scale));
  block.style.paddingBottom = px(m.height * SHARE.gap * k);
  const line = (tag: string, part: string, text: string, sizePx: number, lineHeight: number, lang?: string, dir?: string) => {
    const el = doc.createElement(tag);
    el.className = `quran-item__${part}`;
    el.setAttribute("data-part", part);
    if (lang) el.setAttribute("lang", lang);
    if (dir) el.setAttribute("dir", dir);
    el.style.fontSize = px(sizePx);
    el.style.lineHeight = String(lineHeight);
    el.textContent = text;
    return el;
  };
  if (item.heading) {
    const h = doc.createElement("div");
    h.className = "quran-item__heading";
    h.setAttribute("data-part", "heading");
    h.style.fontSize = px(m.height * SHARE.heading * k);
    h.style.lineHeight = String(LINE_HEIGHT.heading);
    h.style.paddingBottom = px(m.height * SHARE.inner * k);
    const t = doc.createElement("span");
    t.textContent = item.heading.tname;
    const n = doc.createElement("span");
    n.className = "quran-item__heading-ar";
    n.setAttribute("lang", "ar");
    n.setAttribute("dir", "rtl");
    n.textContent = item.heading.name;
    h.append(t, doc.createTextNode(S.headerSeparator), n);
    block.append(h);
  }
  if (item.basmalah !== undefined) block.append(line("p", "basmalah", item.basmalah, m.height * SHARE.arabic * k, LINE_HEIGHT.arabic, "ar", "rtl"));
  if (item.arabic !== undefined) block.append(line("p", "arabic", item.arabic, m.height * SHARE.arabic * k, LINE_HEIGHT.arabic, "ar", "rtl"));
  if (item.translation !== undefined) {
    const en = line("p", "translation", item.translation, m.height * SHARE.english * k, LINE_HEIGHT.english, "en", "ltr");
    if (item.arabic !== undefined || item.basmalah !== undefined) en.style.paddingTop = px(m.height * SHARE.inner * k);
    block.append(en);
  }
  return block;
}

/** The verse range of a page, grouped by surah: `tname · name · 67:1–4`, joined with " | ". */
export function headerSegments(page: Page, names: Record<string, SurahNames>): { tname?: string; name?: string; range: string }[] {
  const groups: { surah: number; first: number; last: number }[] = [];
  for (const it of page.items) {
    const g = groups[groups.length - 1];
    if (g && g.surah === it.ref.surah) g.last = it.ref.ayah;
    else groups.push({ surah: it.ref.surah, first: it.ref.ayah, last: it.ref.ayah });
  }
  return groups.map((g) => {
    const range = g.first === g.last ? `${g.surah}:${g.first}` : `${g.surah}:${g.first}${S.rangeDash}${g.last}`;
    const n = names[String(g.surah)];
    return n ? { tname: n.tname, name: n.name, range } : { range };
  });
}

export function buildHeader(doc: Document, page: Page, names: Record<string, SurahNames>, m: Metrics): HTMLElement {
  const header = doc.createElement("div");
  header.className = "quran-page__header";
  header.setAttribute("data-quran-header", "");
  header.style.fontSize = px(m.headerPx);
  header.style.lineHeight = String(LINE_HEIGHT.header);
  header.style.width = px(m.columnWidth);
  header.style.height = px(headerHeight(m));
  header.style.marginBottom = px(m.headerGap);
  headerSegments(page, names).forEach((seg, i) => {
    if (i > 0) header.append(doc.createTextNode(S.headerJoin));
    if (seg.tname !== undefined && seg.name !== undefined) {
      const t = doc.createElement("span");
      t.setAttribute("data-header-tname", "");
      t.textContent = seg.tname;
      const n = doc.createElement("span");
      n.setAttribute("data-header-name", "");
      n.setAttribute("lang", "ar");
      n.setAttribute("dir", "rtl");
      n.textContent = seg.name;
      header.append(t, doc.createTextNode(S.headerSeparator), n, doc.createTextNode(S.headerSeparator));
    }
    const r = doc.createElement("span");
    r.setAttribute("data-header-range", "");
    r.textContent = seg.range;
    header.append(r);
  });
  return header;
}

/** The header is one line of fixed height. */
export function headerHeight(m: Metrics): number {
  return m.headerPx * LINE_HEIGHT.header;
}

/** Height left for verses on a page. */
export function bodyHeight(m: Metrics): number {
  return Math.max(0, m.height - 2 * m.padY - headerHeight(m) - m.headerGap);
}

/** A whole page: header, then the verse blocks in a column of the body height. */
export function buildPage(doc: Document, page: Page, index: number, names: Record<string, SurahNames>, m: Metrics): HTMLElement {
  const section = doc.createElement("section");
  section.className = "quran-page";
  section.setAttribute("data-quran-page", String(index));
  section.style.width = px(m.width);
  section.style.height = px(m.height);
  section.style.paddingTop = px(m.padY);
  section.style.paddingBottom = px(m.padY);
  section.append(buildHeader(doc, page, names, m));
  const body = doc.createElement("div");
  body.className = "quran-page__body";
  body.setAttribute("data-quran-body", "");
  body.style.width = px(m.columnWidth);
  body.style.height = px(bodyHeight(m));
  for (const item of page.items) body.append(buildItem(doc, item, m));
  section.append(body);
  return section;
}
