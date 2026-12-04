// @vitest-environment jsdom
// Session 20, Alfian's request of 5 December 2026 (no PRD criterion): "sometimes a new qasidah is
// added, allow me to add qasidahs through uploading a pdf". One PDF is one qasidah. The US-016
// machinery is reused: the file is checked (a PDF pdf.js can open, else PDF-INVALID), copied into
// the app-data store, and the qasidah is recorded only once the copy is complete. Added qasidahs come
// after the bundled ones, open and Send like them, persist, and can be removed. pdf.js is the
// session 5 fake (no canvas in jsdom); real pdf.js runs in tests/browser/s20-qasidah.spec.ts.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { ShellApp } from "../../src/app/shell/ShellApp";
import type { AppConfig } from "../../src/config/schema";
import { createMemoryBridge, type MemoryBridge } from "../../src/platform/memory";
import { isLiveContent, parseAudienceView } from "../../src/presenting/validate";
import index from "../../src/qasidah/qasidah-index.json";
import { QASIDAH_PDF } from "../../src/qasidah/source";
import { QASIDAH_STRINGS as S } from "../../src/qasidah/strings";
import { fakePageImage, fakePdf, rendered } from "./helpers/fake-pdf";
import { configText, FIXED_CLOCK } from "./helpers/render-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const NAME = "No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF";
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

interface Added {
  id: string;
  file: string;
  transliteration: string;
  arabic: string | null;
  originalName: string;
  added: string;
}
const addedOf = (mem: MemoryBridge): Added[] => (JSON.parse(mem.files()["config.json"]) as { qasidah?: { added?: Added[] } }).qasidah?.added ?? [];
const withAdded = (list: Added[]) => (c: AppConfig) => void ((c as unknown as { qasidah: { added: Added[] } }).qasidah = { added: list });

function memory(options: { edit?: (c: AppConfig) => void; pdfFiles?: Record<string, Uint8Array> } = {}) {
  return createMemoryBridge(null, {
    files: { "config.json": configText(options.edit) },
    bundled: { [QASIDAH_PDF.path]: fakePdf(index.pdf.pages) },
    pdfFiles: options.pdfFiles ?? {},
    clock: FIXED_CLOCK,
  });
}

async function mount(mem: MemoryBridge) {
  render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  fireEvent.click(document.querySelector('[data-rail-entry="qasidah"]')!);
  await waitFor(() => expect(document.querySelector("[data-qasidah-grid]")).not.toBeNull());
}

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const tiles = () => Array.from(document.querySelectorAll("[data-qasidah-id]"), (t) => t.getAttribute("data-qasidah-id"));
const submit = () => q<HTMLButtonElement>("[data-qasidah-add-submit]")!;
const counter = () => q("[data-slide-counter]")?.textContent;
const sendButton = () => q<HTMLButtonElement>(".outlet [data-send-to-screen] button");

/** Open the add form and fill it; nothing is submitted. */
async function fill(file: { name: string; bytes: Uint8Array } | null, name: string, arabic = "") {
  if (!q("[data-qasidah-add-form]")) fireEvent.click(q("[data-qasidah-add-open]")!);
  await waitFor(() => expect(q("[data-qasidah-add-form]")).not.toBeNull());
  if (file) {
    const input = q<HTMLInputElement>("[data-qasidah-add-file]")!;
    const f = new File([file.bytes as Uint8Array<ArrayBuffer>], file.name, { type: "application/pdf" });
    await act(async () => void fireEvent.change(input, { target: { files: [f] } }));
  }
  act(() => void fireEvent.change(q("[data-qasidah-add-name]")!, { target: { value: name } }));
  act(() => void fireEvent.change(q("[data-qasidah-add-arabic]")!, { target: { value: arabic } }));
}

async function add(file: { name: string; bytes: Uint8Array }, name: string, arabic = "") {
  await fill(file, name, arabic);
  await act(async () => void fireEvent.click(submit()));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const BURDAH = { name: "Burdah 2027.pdf", bytes: fakePdf(4) };
// Typed with spaces around and tashkeel: stored and shown exactly as typed (Text rule).
const TYPED = " Qasidah al-Burdah (2027) ";
const TYPED_AR = "قَصِيدَةُ البُرْدَة ";

describe(`${NAME}`, () => {
  test(`${NAME}: the Qasidah view has an Add control labelled from the qasidah strings module, and its form takes a PDF, a name and an optional Arabic name`, async () => {
    await mount(memory());
    expect(q("[data-qasidah-add-open]")!.textContent).toBe(S.add);
    fireEvent.click(q("[data-qasidah-add-open]")!);
    const file = q<HTMLInputElement>("[data-qasidah-add-file]")!;
    expect(file.type).toBe("file");
    expect(file.accept).toBe(".pdf,application/pdf");
    expect(q("[data-qasidah-add-name]")!.getAttribute("aria-label")).toBe(S.addName);
    expect(q("[data-qasidah-add-arabic]")!.getAttribute("aria-label")).toBe(S.addArabic);
    expect(q("[data-qasidah-add-arabic]")!.getAttribute("dir")).toBe("rtl");
    expect(submit().textContent).toBe(S.addSubmit);
    fireEvent.click(q("[data-qasidah-add-cancel]")!);
    expect(q("[data-qasidah-add-form]")).toBeNull();
  });

  test(`${NAME}: US-016-AC2: adding copies the PDF into the store, then records the qasidah (after the copy), shown after the ${entries.length} bundled ones and marked as added`, async () => {
    const mem = memory();
    await mount(mem);
    await add(BURDAH, TYPED, TYPED_AR);
    await waitFor(() => expect(addedOf(mem)).toHaveLength(1));
    const record = addedOf(mem)[0];
    expect(record).toEqual({ id: "added:qasidah-1", file: "qasidah-1.pdf", transliteration: TYPED, arabic: TYPED_AR, originalName: "Burdah 2027.pdf", added: "2026-12-03T10:00:00.000Z" });
    expect(Array.from(mem.pdfFiles()["qasidah-1.pdf"])).toEqual(Array.from(BURDAH.bytes));
    const order = mem.mutations.filter((m) => m === "qasidahPdfAdd" || m === "configSave");
    expect(order[0]).toBe("qasidahPdfAdd");
    expect(order).toContain("configSave");
    // After the 80 bundled qasidahs, marked as added, names exactly as typed.
    expect(tiles()).toEqual([...entries.map((e) => e.id), record.id]);
    const tile = q(`[data-qasidah-id="${record.id}"]`)!;
    expect(tile.hasAttribute("data-qasidah-added")).toBe(true);
    expect(tile.querySelector("[data-qasidah-tag]")!.textContent).toBe(S.addedTag);
    expect(tile.querySelector("[data-qasidah-transliteration]")!.textContent).toBe(TYPED);
    expect(tile.querySelector("[data-qasidah-arabic]")!.textContent).toBe(TYPED_AR);
    // The form closes after a successful add.
    expect(q("[data-qasidah-add-form]")).toBeNull();
  });

  test(`${NAME}: added qasidahs keep the order they were added in; an Arabic name left empty is stored as none`, async () => {
    const mem = memory();
    await mount(mem);
    await add(BURDAH, "First");
    await waitFor(() => expect(addedOf(mem)).toHaveLength(1));
    await add({ name: "b.pdf", bytes: fakePdf(2) }, "Second");
    await waitFor(() => expect(addedOf(mem)).toHaveLength(2));
    expect(addedOf(mem).map((a) => [a.transliteration, a.arabic, a.file])).toEqual([
      ["First", null, "qasidah-1.pdf"],
      ["Second", null, "qasidah-2.pdf"],
    ]);
    expect(tiles().slice(entries.length)).toEqual(["added:qasidah-1", "added:qasidah-2"]);
    expect(q('[data-qasidah-id="added:qasidah-2"] [data-qasidah-arabic]')).toBeNull();
  });

  test(`${NAME}: US-017-AC3: an added qasidah opens the PDF slide view at page 1 of its own PDF, and Send sends kind pdf with the whole qasidah`, async () => {
    const mem = memory();
    await mount(mem);
    await add(BURDAH, TYPED);
    await waitFor(() => expect(addedOf(mem)).toHaveLength(1));
    fireEvent.click(q('[data-qasidah-id="added:qasidah-1"]')!);
    await waitFor(() => expect(counter()).toBe("1 / 4"));
    expect(q('[data-view="pdf"]')).not.toBeNull();
    await waitFor(() => expect(q<HTMLImageElement>("[data-slide-stage] img")?.getAttribute("src")).toBe(fakePageImage(1)));
    await waitFor(() => expect(sendButton()?.disabled ?? true).toBe(false));
    await act(async () => void fireEvent.click(sendButton()!));
    const live = (mem.snapshot() as { live: unknown }).live as { kind: string; title: string; payload: Record<string, unknown> };
    expect(live.kind).toBe("pdf");
    expect(live.title).toBe(TYPED);
    expect(live.payload).toEqual({ added: "added:qasidah-1", pageCount: 4, page: 1, pages: [1, 2, 3, 4].map(fakePageImage) });
    expect(isLiveContent(live)).toBe(true);
  });

  test(`${NAME}: US-016-AC3: a file that is not a PDF pdf.js can open is refused with PDF-INVALID; no record and no file`, async () => {
    const mem = memory();
    await mount(mem);
    const before = mem.files()["config.json"];
    for (const bytes of [new TextEncoder().encode("GIF89a not a pdf"), new TextEncoder().encode("%PDF-1.4 broken, no pages")]) {
      await add({ name: "bad.pdf", bytes }, "Bad");
      await waitFor(() => expect(q("[data-qasidah-add-error]")?.textContent).toBe("This file is not a PDF the app can open. Code PDF-INVALID."));
    }
    expect(mem.files()["config.json"]).toBe(before);
    expect(mem.pdfFiles()).toEqual({});
    expect(mem.mutations).not.toContain("qasidahPdfAdd");
    expect(tiles()).toHaveLength(entries.length);
  });

  test(`${NAME}: a copy that fails midway shows QASIDAH-ADD and leaves no record and no file, partial or whole`, async () => {
    const mem = memory();
    await mount(mem);
    const before = mem.files()["config.json"];
    mem.killNextPdfCopy();
    await add(BURDAH, "Killed");
    await waitFor(() => expect(q("[data-qasidah-add-error]")?.textContent).toBe("The PDF could not be copied, so no qasidah was added. Code QASIDAH-ADD."));
    expect(mem.files()["config.json"]).toBe(before);
    expect(mem.pdfFiles()).toEqual({});
    expect(tiles()).toHaveLength(entries.length);
  });

  test(`${NAME}: a PDF that cannot be read from the picker ends the busy state and shows QASIDAH-ADD; nothing is copied or recorded`, async () => {
    const mem = memory();
    await mount(mem);
    const before = mem.files()["config.json"];
    await fill(BURDAH, "Unreadable");
    const input = q<HTMLInputElement>("[data-qasidah-add-file]")!;
    const f = new File([BURDAH.bytes as Uint8Array<ArrayBuffer>], BURDAH.name, { type: "application/pdf" });
    Object.defineProperty(f, "arrayBuffer", { value: () => Promise.reject(new Error("NotReadableError: the file could not be read")) });
    await act(async () => void fireEvent.change(input, { target: { files: [f] } }));
    await act(async () => void fireEvent.click(submit()));
    await waitFor(() => expect(q("[data-qasidah-add-error]")?.textContent).toBe("The PDF could not be copied, so no qasidah was added. Code QASIDAH-ADD."));
    expect(submit().textContent).toBe(S.addSubmit);
    expect(submit().disabled).toBe(false);
    expect(mem.mutations).not.toContain("qasidahPdfAdd");
    expect(mem.files()["config.json"]).toBe(before);
    expect(mem.pdfFiles()).toEqual({});
    expect(mem.logLines().some((l) => l.includes("QASIDAH-ADD"))).toBe(true);
  });

  test(`${NAME}: US-016-AC2: when the record cannot be saved (CONFIG-SAVE) the add is not reported as done: QASIDAH-ADD shows, the copy is deleted and nothing is listed`, async () => {
    const mem = memory();
    await mount(mem);
    mem.killNextWriteAfterTemp();
    await add(BURDAH, "Not saved");
    await waitFor(() => expect(q("[data-qasidah-add-error]")?.textContent).toBe("The PDF could not be copied, so no qasidah was added. Code QASIDAH-ADD."));
    // The form stays open (no success), nothing is listed, no record on disk, no copy left.
    expect(q("[data-qasidah-add-form]")).not.toBeNull();
    expect(tiles()).toHaveLength(entries.length);
    await waitFor(() => expect(mem.pdfFiles()).toEqual({}));
    expect(addedOf(mem)).toEqual([]);
    expect(mem.mutations).toContain("qasidahPdfRemove");
  });

  test(`${NAME}: the add is refused without a name (empty or only spaces) or without a file: nothing is copied or recorded`, async () => {
    const mem = memory();
    await mount(mem);
    const before = mem.files()["config.json"];
    await fill(BURDAH, "");
    expect(submit().disabled).toBe(true);
    await fill(BURDAH, "   \n ");
    expect(submit().disabled).toBe(true);
    // Submitting the form some other way (Enter) adds nothing either.
    await act(async () => void fireEvent.submit(q("[data-qasidah-add-form]")!));
    fireEvent.click(q("[data-qasidah-add-cancel]")!);
    await fill(null, "Named but no file");
    expect(submit().disabled).toBe(true);
    await act(async () => void fireEvent.submit(q("[data-qasidah-add-form]")!));
    expect(mem.mutations).not.toContain("qasidahPdfAdd");
    expect(mem.files()["config.json"]).toBe(before);
    expect(mem.pdfFiles()).toEqual({});
  });

  test(`${NAME}: added qasidahs persist: a new start on the same store lists and opens them`, async () => {
    const mem = memory();
    await mount(mem);
    await add(BURDAH, TYPED, TYPED_AR);
    await waitFor(() => expect(addedOf(mem)).toHaveLength(1));
    cleanup();
    await mount(mem);
    expect(tiles()).toEqual([...entries.map((e) => e.id), "added:qasidah-1"]);
    expect(q('[data-qasidah-id="added:qasidah-1"] [data-qasidah-transliteration]')!.textContent).toBe(TYPED);
    fireEvent.click(q('[data-qasidah-id="added:qasidah-1"]')!);
    await waitFor(() => expect(counter()).toBe("1 / 4"));
  });

  test(`${NAME}: Remove asks once, then deletes the qasidah's record and its copied file; Keep changes nothing`, async () => {
    const a: Added = { id: "added:qasidah-1", file: "qasidah-1.pdf", transliteration: "One", arabic: null, originalName: "one.pdf", added: "2026-12-01T09:00:00.000Z" };
    const b: Added = { ...a, id: "added:qasidah-2", file: "qasidah-2.pdf", transliteration: "Two", originalName: "two.pdf" };
    const mem = memory({ edit: withAdded([a, b]), pdfFiles: { [a.file]: fakePdf(2), [b.file]: fakePdf(3), "remind-1.pdf": fakePdf(1) } });
    await mount(mem);
    expect(tiles().slice(entries.length)).toEqual([a.id, b.id]);
    // Bundled qasidahs have no Remove.
    expect(document.querySelectorAll("[data-qasidah-remove]")).toHaveLength(2);
    const before = mem.files()["config.json"];
    fireEvent.click(q(`[data-qasidah-remove="${a.id}"]`)!);
    expect(q("[data-qasidah-remove-confirm]")!.getAttribute("role")).toBe("alertdialog");
    fireEvent.click(q("[data-qasidah-remove-no]")!);
    expect(q("[data-qasidah-remove-confirm]")).toBeNull();
    expect(mem.files()["config.json"]).toBe(before);
    expect(Object.keys(mem.pdfFiles()).sort()).toEqual(["qasidah-1.pdf", "qasidah-2.pdf", "remind-1.pdf"]);

    fireEvent.click(q(`[data-qasidah-remove="${a.id}"]`)!);
    await act(async () => void fireEvent.click(q("[data-qasidah-remove-yes]")!));
    await waitFor(() => expect(addedOf(mem).map((x) => x.id)).toEqual([b.id]));
    await waitFor(() => expect(Object.keys(mem.pdfFiles()).sort()).toEqual(["qasidah-2.pdf", "remind-1.pdf"]));
    expect(tiles().slice(entries.length)).toEqual([b.id]);
    // The record goes first, then the file.
    const order = mem.mutations.filter((m) => m === "qasidahPdfRemove" || m === "configSave");
    expect(order.slice(-2)).toEqual(["configSave", "qasidahPdfRemove"]);
  });

  test(`${NAME}: when Remove cannot save the config (CONFIG-SAVE), QASIDAH-REMOVE shows, the qasidah stays listed and its file is kept`, async () => {
    const a: Added = { id: "added:qasidah-1", file: "qasidah-1.pdf", transliteration: "One", arabic: null, originalName: "one.pdf", added: "2026-12-01T09:00:00.000Z" };
    const b: Added = { ...a, id: "added:qasidah-2", file: "qasidah-2.pdf", transliteration: "Two", originalName: "two.pdf" };
    const mem = memory({ edit: withAdded([a, b]), pdfFiles: { [a.file]: fakePdf(2), [b.file]: fakePdf(3) } });
    await mount(mem);
    mem.killNextWriteAfterTemp();
    fireEvent.click(q(`[data-qasidah-remove="${a.id}"]`)!);
    await act(async () => void fireEvent.click(q("[data-qasidah-remove-yes]")!));
    await waitFor(() => expect(q("[data-qasidah-remove-error]")?.textContent).toBe("The qasidah could not be removed. Code QASIDAH-REMOVE."));
    // Restored in place (same order), its file kept, its record still on disk.
    expect(tiles().slice(entries.length)).toEqual([a.id, b.id]);
    expect(Object.keys(mem.pdfFiles()).sort()).toEqual(["qasidah-1.pdf", "qasidah-2.pdf"]);
    expect(mem.mutations).not.toContain("qasidahPdfRemove");
    await waitFor(() => expect(addedOf(mem).map((x) => x.id)).toEqual([a.id, b.id]));
  });

  test(`${NAME}: a new copy never takes the id of a record whose file is missing`, async () => {
    const gone: Added = { id: "added:qasidah-1", file: "qasidah-1.pdf", transliteration: "Gone", arabic: null, originalName: "gone.pdf", added: "2026-12-01T09:00:00.000Z" };
    const mem = memory({ edit: withAdded([gone]) });
    await mount(mem);
    await add(BURDAH, "New one");
    await waitFor(() => expect(addedOf(mem)).toHaveLength(2));
    expect(addedOf(mem).map((r) => [r.id, r.file])).toEqual([
      ["added:qasidah-1", "qasidah-1.pdf"],
      ["added:qasidah-2", "qasidah-2.pdf"],
    ]);
    expect(Object.keys(mem.pdfFiles())).toEqual(["qasidah-2.pdf"]);
    expect(tiles().slice(entries.length)).toEqual(["added:qasidah-1", "added:qasidah-2"]);
  });

  test(`${NAME}: an added qasidah whose copy is missing shows QASIDAH-FILE in the slide view and offers no Send`, async () => {
    const a: Added = { id: "added:qasidah-1", file: "qasidah-1.pdf", transliteration: "Gone", arabic: null, originalName: "gone.pdf", added: "2026-12-01T09:00:00.000Z" };
    await mount(memory({ edit: withAdded([a]) }));
    fireEvent.click(q(`[data-qasidah-id="${a.id}"]`)!);
    await waitFor(() => expect(q("[data-pdf-error]")?.textContent).toBe("This added qasidah's PDF could not be opened. Remove it and add it again. Code QASIDAH-FILE."));
    expect(q('[data-pdf-state="error"]')).not.toBeNull();
    expect(q<HTMLButtonElement>(".outlet [data-send-to-screen] button")?.disabled ?? true).toBe(true);
  });

  test(`${NAME}: a malformed stored record is not listed (and nothing else breaks)`, async () => {
    const good: Added = { id: "added:qasidah-1", file: "qasidah-1.pdf", transliteration: "Good", arabic: null, originalName: "g.pdf", added: "2026-12-01T09:00:00.000Z" };
    const mem = memory({ edit: (c) => void ((c as unknown as { qasidah: unknown }).qasidah = { added: [{ id: 5 }, null, good, { ...good, id: "added:qasidah-9", transliteration: "" }] }) });
    await mount(mem);
    expect(tiles().slice(entries.length)).toEqual([good.id]);
  });

  test(`${NAME}: US-017-AC3: a pdf payload naming an added qasidah is live content only when it names nothing else and is well formed`, () => {
    const pages = ["data:image/jpeg;base64,AA", "data:image/jpeg;base64,BB"];
    const ok = { kind: "pdf", title: "T", payload: { added: "added:qasidah-1", pageCount: 2, page: 2, pages } };
    expect(isLiveContent(ok)).toBe(true);
    for (const payload of [
      { ...ok.payload, added: "" },
      { ...ok.payload, added: 7 },
      { ...ok.payload, slot: "remind" },
      { ...ok.payload, source: "qasidah", firstPage: 1 },
      { ...ok.payload, firstPage: 1 },
      { ...ok.payload, page: 3 },
      { ...ok.payload, pages: pages.slice(0, 1) },
    ]) {
      expect(isLiveContent({ ...ok, payload }), JSON.stringify(payload)).toBe(false);
    }
  });

  test(`${NAME}: US-017-AC3: the added id must be the id the store makes (added:qasidah-<n>); any other string is refused by the host (Send) and by the audience`, () => {
    const pages = ["data:image/jpeg;base64,AA"];
    const live = (added: string) => ({ kind: "pdf", title: "T", payload: { added, pageCount: 1, page: 1, pages } });
    const audience = (added: string) => parseAudienceView({ audience: "live", live: live(added), keyboard: "on", idleScreen: "revamp" }, "revamp");
    for (const good of ["added:qasidah-1", "added:qasidah-42", "added:qasidah-123456789012"]) {
      expect(isLiveContent(live(good)), good).toBe(true);
      expect(audience(good), good).not.toBeNull();
    }
    for (const bad of [
      "../x",
      "added:../x",
      "qasidah-1.pdf/..",
      "added:qasidah-1.pdf/..",
      "added:qasidah-1.pdf",
      "qasidah-1",
      "added:qasidah-",
      "added:qasidah-x",
      "added:qasidah-1234567890123",
      "added:remind-1",
      " added:qasidah-1",
      "added:qasidah-1 ",
      "added: qasidah-1",
      "added:qasidah-1\n",
      "",
      " ",
    ]) {
      expect(isLiveContent(live(bad)), JSON.stringify(bad)).toBe(false);
      expect(audience(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});
