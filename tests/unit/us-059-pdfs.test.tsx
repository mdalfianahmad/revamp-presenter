// @vitest-environment jsdom
// US-059: the PDFs rail entry (Alfian's request, 30 December 2026): a last-minute PDF, chosen and
// opened at once. pdf.js is the session 5 fake; the real one: tests/browser/us-058-rail-menus.spec.ts.
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, waitFor } from "@testing-library/react";
import type { AddedQasidahRecord } from "../../src/config/schema";
import type { MemoryBridge } from "../../src/platform/memory";
import { isLiveContent } from "../../src/presenting/validate";
import { fakePdf } from "./helpers/fake-pdf";
import { renderPdfShell } from "./helpers/pdf-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const open = () => act(() => void fireEvent.click(q('[data-rail-entry="pdfs"]')!));
const saved = (mem: MemoryBridge) => (JSON.parse(mem.files()["config.json"]) as { pdf: { added: AddedQasidahRecord[] }; qasidah: { added: AddedQasidahRecord[] } });
const names = () => Array.from(document.querySelectorAll("[data-pdfs-open]"), (b) => b.textContent);
const rec = (n: number, name: string): AddedQasidahRecord => ({ id: `added:qasidah-${n}`, file: `qasidah-${n}.pdf`, transliteration: name, arabic: null, originalName: `${name}.pdf`, added: "2026-12-01T09:00:00.000Z" });

async function choose(name: string, bytes: Uint8Array) {
  act(() => void fireEvent.click(q("[data-pdfs-choose]")!));
  const input = q<HTMLInputElement>('input[data-pdf-picker="pdfs"]')!;
  expect(input.accept).toBe(".pdf,application/pdf");
  Object.defineProperty(input, "files", { value: [new File([bytes as Uint8Array<ArrayBuffer>], name, { type: "application/pdf" })] });
  await act(async () => void fireEvent.change(input));
}

describe("US-059 PDFs", () => {
  test("US-059-AC1: choosing a PDF copies it, records it and opens it, ready to send", async () => {
    const { mem } = await renderPdfShell();
    open();
    await choose("Khutbah 31 Dec.PDF", fakePdf(3));
    await waitFor(() => expect(q("[data-slide-counter]")?.textContent).toBe("1 / 3"));
    expect(q(".pdf-view__title")!.textContent).toBe("Khutbah 31 Dec");
    expect(saved(mem).pdf.added).toMatchObject([{ file: "qasidah-1.pdf", transliteration: "Khutbah 31 Dec", originalName: "Khutbah 31 Dec.PDF" }]);
    expect(saved(mem).qasidah.added).toEqual([]);
    const send = () => q<HTMLButtonElement>(".outlet [data-send-to-screen] button");
    await waitFor(() => expect(send()?.disabled).toBe(false));
    act(() => void fireEvent.click(send()!));
    const live = (mem.snapshot() as { live: { title: string; payload: { added: string; pageCount: number } } }).live;
    expect(isLiveContent(live)).toBe(true);
    expect([live.title, live.payload.added, live.payload.pageCount]).toEqual(["Khutbah 31 Dec", "added:qasidah-1", 3]);
  });

  test("US-059-AC2: earlier PDFs are listed newest first and open again; they are not in the Qasidah grid", async () => {
    await renderPdfShell({}, { edit: (c) => void (c.pdf.added = [rec(1, "Old"), rec(2, "New")]) });
    open();
    expect(names()).toEqual(["New1 Dec 2026", "Old1 Dec 2026"]);
    act(() => void fireEvent.click(q('[data-rail-entry="qasidah"]')!));
    expect(q('[data-qasidah-id="added:qasidah-1"]')).toBeNull();
  });

  test("US-059-AC2: a new PDF never takes the file of an added qasidah, even one whose copy is missing", async () => {
    const { mem } = await renderPdfShell({}, { edit: (c) => void (c.qasidah.added = [rec(1, "Burdah")]) });
    open();
    await choose("a.pdf", fakePdf(1));
    await waitFor(() => expect(saved(mem).pdf.added.map((r) => r.file)).toEqual(["qasidah-2.pdf"]));
    expect(saved(mem).qasidah.added).toHaveLength(1);
  });

  test("US-059-AC3: Remove asks once, then deletes the entry and its copy", async () => {
    const { mem } = await renderPdfShell();
    open();
    await choose("a.pdf", fakePdf(1));
    await waitFor(() => expect(q("[data-slide-counter]")).not.toBeNull());
    open();
    act(() => void fireEvent.click(q("[data-pdfs-remove]")!));
    act(() => void fireEvent.click(q("[data-pdfs-remove-no]")!));
    expect(names()).toHaveLength(1);
    act(() => void fireEvent.click(q("[data-pdfs-remove]")!));
    await act(async () => void fireEvent.click(q("[data-pdfs-remove-yes]")!));
    await waitFor(() => expect(names()).toEqual([]));
    expect(saved(mem).pdf.added).toEqual([]);
    expect(mem.pdfFiles()).toEqual({});
  });

  test("US-059-AC4: a file that is not a PDF, and a copy that fails, say so and add nothing", async () => {
    const { mem } = await renderPdfShell();
    open();
    await choose("a.pdf", new TextEncoder().encode("hello"));
    await waitFor(() => expect(q("[data-pdfs-error]")?.textContent).toContain("Code PDF-INVALID."));
    mem.killNextPdfCopy();
    await choose("a.pdf", fakePdf(1));
    await waitFor(() => expect(q("[data-pdfs-error]")?.textContent).toBe("The PDF could not be copied, so it was not added. Code UPLOAD-ADD."));
    expect(names()).toEqual([]);
    expect(q("[data-pdfs-view]")).not.toBeNull();
  });
});
