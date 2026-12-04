// @vitest-environment jsdom
// Session 17, Alfian's request of 4 December 2026: the Qasidah view (a grid of buttons, one per
// qasidah of the bundled PDF) and the bundled PDF in the PDF slide view, on the shipped host shell
// with the in-memory bridge. pdf.js is replaced by the session 5 fake (no canvas in jsdom); the
// real PDF is rendered by pdf.js in Chromium and WebKit in tests/browser/s17-qasidah.spec.ts.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { ShellApp } from "../../src/app/shell/ShellApp";
import type { AppConfig } from "../../src/config/schema";
import { createMemoryBridge } from "../../src/platform/memory";
import { isLiveContent } from "../../src/presenting/validate";
import index from "../../src/qasidah/qasidah-index.json";
import { QASIDAH_PDF } from "../../src/qasidah/source";
import { fakePageImage, fakePdf, rendered } from "./helpers/fake-pdf";
import { configText, crumbs, FIXED_CLOCK } from "./helpers/render-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const NAME = "No PRD criterion: Alfian's request, 4 December 2026 — Qasidah";
const PAGES = index.pdf.pages;
const entries = index.entries;

class FakeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => {
  rendered.length = 0;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
});
afterEach(() => {
  cleanup();
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

async function shell(options: { edit?: (c: AppConfig) => void; bundled?: Record<string, Uint8Array> } = {}) {
  const mem = createMemoryBridge(null, {
    files: { "config.json": configText(options.edit) },
    bundled: options.bundled ?? { [QASIDAH_PDF.path]: fakePdf(PAGES) },
    clock: FIXED_CLOCK,
  });
  render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  return { mem };
}

const openGrid = () => fireEvent.click(document.querySelector('[data-rail-entry="qasidah"]')!);
const tiles = () => Array.from(document.querySelectorAll<HTMLButtonElement>("[data-qasidah-id]"));
const tile = (id: string) => document.querySelector<HTMLButtonElement>(`[data-qasidah-id="${id}"]`)!;
const counter = () => document.querySelector("[data-slide-counter]")?.textContent;
const stageImage = () => document.querySelector<HTMLImageElement>("[data-slide-stage] img")?.getAttribute("src") ?? null;
const sendButton = () => document.querySelector<HTMLButtonElement>(".outlet [data-send-to-screen] button");
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

async function openQasidah(id: string) {
  openGrid();
  fireEvent.click(tile(id));
  const q = entries.find((e) => e.id === id)!;
  await waitFor(() => expect(counter()).toBe(`${q.startPage} / ${PAGES}`));
  return q;
}
/** Send is shown enabled once the shown page's section is drawn (fake pages draw at once). */
const sendReady = () => waitFor(() => expect(sendButton()?.disabled ?? true).toBe(false));

describe(`${NAME} view`, () => {
  test(`${NAME}: the rail Qasidah entry opens a grid with one button per qasidah of the index pages (${entries.length}), in index order, titled from config`, async () => {
    await shell();
    openGrid();
    await waitFor(() => expect(document.querySelector('[data-view="qasidah"]')).not.toBeNull());
    // The 79 qasidahs the index pages link, then Alfian's addition of 4 December 2026 (one, last).
    expect(entries.filter((e) => !("addedFrom" in e)).length).toBe(79);
    expect(tiles().map((t) => t.getAttribute("data-qasidah-id"))).toEqual(entries.map((e) => e.id));
    expect(tiles().map((t) => Number(t.getAttribute("data-start-page")))).toEqual(entries.map((e) => e.startPage));
    expect(document.querySelector(".qasidah-view__title")?.textContent).toBe("Qasidah");
    expect(crumbs()).toEqual(["Home", "Qasidah"]);
    // A menu, like a hub: no Send to screen.
    expect(sendButton()).toBeNull();
  });

  test(`${NAME}: Alfian's decision of 4 December 2026: the last button is "Prayer for Palestine" (no index-page link), opening its outline section's first page`, async () => {
    await shell();
    openGrid();
    const last = tiles()[tiles().length - 1];
    expect(last.getAttribute("data-qasidah-id")).toBe("prayer-for-palestine");
    expect(last.querySelector("[data-qasidah-transliteration]")!.textContent).toBe("Prayer for Palestine");
    const section = index.sections.find((s) => s.title === "Prayer for Palestine")!;
    expect(Number(last.getAttribute("data-start-page"))).toBe(section.startPage);
    fireEvent.click(last);
    await waitFor(() => expect(counter()).toBe(`${section.startPage} / ${PAGES}`));
  });

  test(`${NAME}: each button shows the Arabic name byte-equal to the stored string and the transliteration as stored; no Arabic element when none is stored`, async () => {
    await shell();
    openGrid();
    const enc = new TextEncoder();
    for (const e of entries) {
      const t = tile(e.id);
      expect(t.querySelector("[data-qasidah-transliteration]")!.textContent).toBe(e.transliteration);
      const ar = t.querySelector("[data-qasidah-arabic]");
      if (e.arabic === null) expect(ar, e.id).toBeNull();
      else {
        expect(Array.from(enc.encode(ar!.textContent!)), e.id).toEqual(Array.from(enc.encode(e.arabic)));
        expect(ar!.getAttribute("dir")).toBe("rtl");
        expect(ar!.getAttribute("lang")).toBe("ar");
      }
    }
    expect(entries.filter((e) => e.arabic !== null).length).toBeGreaterThan(60);
  });

  test(`${NAME}: a button opens the PDF slide view on the bundled PDF at that qasidah's start page, with the counter, steps and thumbnails of the slide viewer`, async () => {
    const { mem } = await shell();
    const q = await openQasidah("abki-ala-al-quds");
    expect(document.querySelector('[data-view="pdf"]')?.getAttribute("data-pdf-source")).toBe("qasidah");
    expect(mem.platformCalls()).toContain("readPackagedPdf:qasidah");
    await waitFor(() => expect(stageImage()).toBe(fakePageImage(q.startPage)));
    expect(document.querySelector("[data-slide-viewer]")).not.toBeNull();
    expect(document.querySelector("[data-slide-stage]")?.getAttribute("data-stage")).toBe("black");
    expect(document.querySelectorAll("[data-thumb]")).toHaveLength(PAGES);
    expect(crumbs()).toEqual(["Home", "Qasidah", q.transliteration]);
    fireEvent.click(button("Next slide"));
    expect(counter()).toBe(`${q.startPage + 1} / ${PAGES}`);
    fireEvent.click(button("Back"));
    await waitFor(() => expect(document.querySelector('[data-view="qasidah"]')).not.toBeNull());
  });

  test(`${NAME}: previous and next are not clamped to the qasidah: the whole PDF stays navigable`, async () => {
    await shell();
    const q = await openQasidah("abki-ala-al-quds");
    fireEvent.click(button("Previous slide"));
    expect(counter()).toBe(`${q.startPage - 1} / ${PAGES}`);
    await waitFor(() => expect(stageImage()).toBe(fakePageImage(q.startPage - 1)));
  });

  test(`${NAME}: thumbnails are drawn lazily: opening the 1206-page PDF draws only the shown qasidah's pages`, async () => {
    await shell();
    const q = await openQasidah("zakal-azim");
    await sendReady();
    const sectionPages = Array.from({ length: q.endPage - q.startPage + 1 }, (_, i) => q.startPage + i);
    expect([...new Set(rendered)].sort((a, b) => a - b)).toEqual(sectionPages);
  });

  test(`${NAME}: Send to screen sends kind pdf with the bundled source and the page shown, holding the qasidah's pages; the state is valid`, async () => {
    const { mem } = await shell();
    const q = await openQasidah("ahmad-ya-habibi");
    fireEvent.click(button("Next slide"));
    await sendReady();
    await act(async () => void fireEvent.click(sendButton()!));
    await waitFor(() => expect(mem.snapshot()).toMatchObject({ audience: "live" }));
    const live = (mem.snapshot() as { live: { kind: string; title: string; payload: Record<string, unknown> } }).live;
    const count = q.endPage - q.startPage + 1;
    expect(live.kind).toBe("pdf");
    expect(live.title).toBe(q.transliteration);
    expect(live.payload).toEqual({
      source: "qasidah",
      firstPage: q.startPage,
      pageCount: count,
      page: 2,
      pages: Array.from({ length: count }, (_, i) => fakePageImage(q.startPage + i)),
    });
    // The page in the PDF is firstPage + page - 1: the page shown at Send.
    expect((live.payload.firstPage as number) + (live.payload.page as number) - 1).toBe(q.startPage + 1);
    expect(isLiveContent(live)).toBe(true);
  });

  test(`${NAME}: Send at a qasidah's start page shows that start page (page 1 of its range)`, async () => {
    const { mem } = await shell();
    const q = await openQasidah("al-khaliq");
    await sendReady();
    await act(async () => void fireEvent.click(sendButton()!));
    await waitFor(() => expect(mem.snapshot()).toMatchObject({ audience: "live", live: { kind: "pdf", payload: { source: "qasidah", firstPage: q.startPage, page: 1 } } }));
  });

  test(`${NAME}: a bundled PDF that cannot be read shows QASIDAH-PDF and Send stays disabled; presenting state is unchanged`, async () => {
    const { mem } = await shell({ bundled: {} });
    openGrid();
    fireEvent.click(tile(entries[0].id));
    await waitFor(() => expect(document.querySelector("[data-pdf-error]")?.textContent).toBe("The qasidah slides could not be opened. Reinstall the app. Code QASIDAH-PDF."));
    expect(sendButton()?.disabled).toBe(true);
    expect(mem.snapshot()).toMatchObject({ audience: "idle" });
  });

  test(`${NAME}: the presenting validator accepts a bundled-source pdf payload only with a known source, a first page and no slot`, () => {
    const ok = { kind: "pdf", title: "t", payload: { source: "qasidah", firstPage: 146, pageCount: 2, page: 1, pages: ["a", "b"] } };
    expect(isLiveContent(ok)).toBe(true);
    expect(isLiveContent({ ...ok, payload: { ...ok.payload, source: "other" } })).toBe(false);
    expect(isLiveContent({ ...ok, payload: { ...ok.payload, firstPage: 0 } })).toBe(false);
    expect(isLiveContent({ ...ok, payload: { ...ok.payload, firstPage: undefined } })).toBe(false);
    expect(isLiveContent({ ...ok, payload: { ...ok.payload, slot: "remind" } })).toBe(false);
    // A slot payload is what it was.
    expect(isLiveContent({ kind: "pdf", title: "t", payload: { slot: "remind", pageCount: 1, page: 1, pages: ["a"] } })).toBe(true);
  });
});
