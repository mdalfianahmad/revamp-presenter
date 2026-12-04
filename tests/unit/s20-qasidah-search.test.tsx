// @vitest-environment jsdom
// Session 20, Alfian's request of 5 December 2026 (no PRD criterion): "include a search button beside
// or below 'Qasidah / Choose a qasidah to open its slides' header". A search field filters the grid
// live by transliteration (case- and diacritic-insensitive, on a derived key used only for matching)
// and by the Arabic name; what is shown stays exactly as stored (PRD "Text rule").
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { ShellApp } from "../../src/app/shell/ShellApp";
import type { AppConfig } from "../../src/config/schema";
import { createMemoryBridge } from "../../src/platform/memory";
import index from "../../src/qasidah/qasidah-index.json";
import { matchesQuery, searchKey } from "../../src/qasidah/search";
import { QASIDAH_PDF } from "../../src/qasidah/source";
import { QASIDAH_STRINGS } from "../../src/qasidah/strings";
import { fakePdf, rendered } from "./helpers/fake-pdf";
import { configText, FIXED_CLOCK } from "./helpers/render-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const NAME = "No PRD criterion: Alfian's request, 5 December 2026: qasidah search";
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

/** One qasidah added in the app, with its copy in the store (session 20). */
const ADDED = {
  id: "added:qasidah-1",
  file: "qasidah-1.pdf",
  transliteration: "Ṣalātun ʿAlā al-Nabī",
  arabic: "صَلَاةٌ عَلَى النَّبِي",
  originalName: "Salatun.pdf",
  added: "2026-12-03T10:00:00.000Z",
};

async function shell(edit?: (c: AppConfig) => void) {
  const mem = createMemoryBridge(null, {
    files: { "config.json": configText(edit) },
    bundled: { [QASIDAH_PDF.path]: fakePdf(PAGES) },
    pdfFiles: { [ADDED.file]: fakePdf(3) },
    clock: FIXED_CLOCK,
  });
  render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  fireEvent.click(document.querySelector('[data-rail-entry="qasidah"]')!);
  await waitFor(() => expect(document.querySelector("[data-qasidah-grid]")).not.toBeNull());
  return { mem };
}

const field = () => document.querySelector<HTMLInputElement>("[data-qasidah-search]")!;
const shownIds = () => Array.from(document.querySelectorAll("[data-qasidah-id]"), (t) => t.getAttribute("data-qasidah-id"));
const search = (q: string) => act(() => void fireEvent.change(field(), { target: { value: q } }));

describe(`${NAME}: the derived search key (pure, never shown)`, () => {
  test(`${NAME}: the key folds case, combining marks and the apostrophe and backtick variants, and drops spaces`, () => {
    expect(searchKey("'Alayka Bi Taqwallah")).toBe("alaykabitaqwallah");
    expect(searchKey("Ṣalātun ʿAlā al-Nabī")).toBe(searchKey("salatun ala al-nabi"));
    for (const mark of ["'", "’", "‘", "`", "´", "ʼ", "ʿ", "ʾ"]) expect(searchKey(`Du${mark}a`), mark).toBe("dua");
    // Arabic: harakat, shadda, sukun and the hamza seat fold away; the letters stay.
    expect(searchKey("أَبْكِي عَلَى القُدْس ِ")).toBe(searchKey("ابكي على القدس"));
    // The input string is not changed (the key is a new string).
    const stored = "Abki 'Ala Al Quds";
    searchKey(stored);
    expect(stored).toBe("Abki 'Ala Al Quds");
  });

  test(`${NAME}: matching: an empty or blank query matches all; Arabic matches as stored or without tashkeel`, () => {
    const q = { transliteration: "Abki 'Ala Al Quds", arabic: "أَبْكِي عَلَى القُدْس ِ" };
    expect(matchesQuery(q, "")).toBe(true);
    expect(matchesQuery(q, "   ")).toBe(true);
    expect(matchesQuery(q, "ABKI ALA")).toBe(true);
    expect(matchesQuery(q, "أَبْكِي")).toBe(true);
    expect(matchesQuery(q, "ابكي")).toBe(true);
    expect(matchesQuery(q, "taqwa")).toBe(false);
    expect(matchesQuery({ transliteration: "Never Can We Repay", arabic: null }, "repay")).toBe(true);
    expect(matchesQuery({ transliteration: "Never Can We Repay", arabic: null }, "ابكي")).toBe(false);
  });
});

describe(`${NAME}: the field on the Qasidah view`, () => {
  test(`${NAME}: a search field sits with the header, labelled from the qasidah strings module; empty shows every qasidah`, async () => {
    await shell();
    const head = document.querySelector(".qasidah-view__head")!.parentElement!;
    expect(head.contains(field())).toBe(true);
    expect(field().type).toBe("search");
    expect(field().getAttribute("aria-label")).toBe(QASIDAH_STRINGS.search);
    expect(field().placeholder).toBe(QASIDAH_STRINGS.searchPlaceholder);
    expect(shownIds()).toEqual(entries.map((e) => e.id));
  });

  test(`${NAME}: typing filters the grid live by transliteration, in any case and without the apostrophe`, async () => {
    await shell();
    search("taqwallah");
    expect(shownIds()).toEqual(["alayka-bi-taqwallah"]);
    search("TAQWALLAH");
    expect(shownIds()).toEqual(["alayka-bi-taqwallah"]);
    search("alayka bi");
    expect(shownIds()).toEqual(["alayka-bi-taqwallah"]);
    search("abki ala");
    expect(shownIds()).toEqual(["abki-ala-al-quds"]);
    search("medley");
    expect(shownIds()).toEqual(entries.filter((e) => /medley/i.test(e.transliteration)).map((e) => e.id));
    expect(shownIds().length).toBeGreaterThan(3);
  });

  test(`${NAME}: the Arabic name matches as stored and without tashkeel`, async () => {
    await shell();
    search("أَبْكِي");
    expect(shownIds()).toEqual(["abki-ala-al-quds"]);
    search("ابكي");
    expect(shownIds()).toEqual(["abki-ala-al-quds"]);
  });

  test(`${NAME}: a filtered result shows its Arabic and transliteration byte for byte as stored`, async () => {
    await shell();
    search("ابكي");
    const q = entries.find((e) => e.id === "abki-ala-al-quds")!;
    const tile = document.querySelector('[data-qasidah-id="abki-ala-al-quds"]')!;
    const enc = new TextEncoder();
    expect(Array.from(enc.encode(tile.querySelector("[data-qasidah-arabic]")!.textContent!))).toEqual(Array.from(enc.encode(q.arabic!)));
    expect(Array.from(enc.encode(tile.querySelector("[data-qasidah-transliteration]")!.textContent!))).toEqual(Array.from(enc.encode(q.transliteration)));
    // The query typed is kept as typed, too.
    expect(field().value).toBe("ابكي");
  });

  test(`${NAME}: no match shows the plain message from the strings module; clearing restores every qasidah`, async () => {
    await shell();
    search("zzzz no such qasidah");
    expect(shownIds()).toEqual([]);
    expect(document.querySelector("[data-qasidah-no-match]")?.textContent).toBe(QASIDAH_STRINGS.noMatch);
    search("");
    expect(document.querySelector("[data-qasidah-no-match]")).toBeNull();
    expect(shownIds()).toEqual(entries.map((e) => e.id));
  });

  test(`${NAME}: qasidahs added in the app are searched too (diacritics folded), and shown exactly as stored`, async () => {
    await shell((c) => {
      (c as unknown as { qasidah: { added: unknown[] } }).qasidah = { added: [ADDED] };
    });
    expect(shownIds()).toEqual([...entries.map((e) => e.id), ADDED.id]);
    search("salatun ala");
    expect(shownIds()).toEqual([ADDED.id]);
    const tile = document.querySelector(`[data-qasidah-id="${ADDED.id}"]`)!;
    expect(tile.querySelector("[data-qasidah-transliteration]")!.textContent).toBe(ADDED.transliteration);
    expect(tile.querySelector("[data-qasidah-arabic]")!.textContent).toBe(ADDED.arabic);
    search("صلاة على النبي");
    expect(shownIds()).toEqual([ADDED.id]);
    // A query that only a bundled qasidah matches hides the added one.
    search("taqwallah");
    expect(shownIds().length).toBeGreaterThan(0);
    expect(shownIds()).not.toContain(ADDED.id);
    expect(document.querySelector(`[data-qasidah-id="${ADDED.id}"]`)).toBeNull();
    // A query that matches nothing hides it too, and the no-match message shows.
    search("zzzz no such qasidah");
    expect(shownIds()).toEqual([]);
    expect(document.querySelector(`[data-qasidah-id="${ADDED.id}"]`)).toBeNull();
    expect(document.querySelector("[data-qasidah-no-match]")?.textContent).toBe(QASIDAH_STRINGS.noMatch);
  });

  test(`${NAME}: typing in the field never reaches the presenting keys; with the field unfocused they still drive the live qasidah`, async () => {
    const { mem } = await shell();
    // Put a qasidah on the screen, then come back to the grid.
    fireEvent.click(document.querySelector('[data-qasidah-id="ahmad-ya-habibi"]')!);
    const sendButton = () => document.querySelector<HTMLButtonElement>(".outlet [data-send-to-screen] button");
    await waitFor(() => expect(sendButton()?.disabled ?? true).toBe(false));
    await act(async () => void fireEvent.click(sendButton()!));
    const page = () => (mem.snapshot() as { live: { payload: { page: number } } }).live.payload.page;
    await waitFor(() => expect(page()).toBe(1));
    fireEvent.click(document.querySelector('[data-rail-entry="qasidah"]')!);
    await waitFor(() => expect(field()).not.toBeNull());
    field().focus();
    for (const key of ["ArrowRight", "ArrowDown", "PageDown", "ArrowLeft", "a", "ا"]) {
      await act(async () => void fireEvent.keyDown(field(), { key }));
    }
    expect(page()).toBe(1);
    search("ahmad");
    expect(page()).toBe(1);
    // The field does not steal the keys when it is not where the caret is.
    field().blur();
    await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
    await waitFor(() => expect(page()).toBe(2));
  });
});
