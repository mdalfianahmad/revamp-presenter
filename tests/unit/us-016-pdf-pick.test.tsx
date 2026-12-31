// @vitest-environment jsdom
// US-016 the "Your slide PDFs" settings card on the shipped shell; pdf.js is replaced by a fake.
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { AppConfig } from "../../src/config/schema";
import type { MemoryBridge } from "../../src/platform/memory";
import { fakePageImage, fakePdf } from "./helpers/fake-pdf";
import { counter, openPdfItem, renderPdfShell, settle } from "./helpers/pdf-shell";
import { openTabId } from "./helpers/tabs";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const saved = (mem: MemoryBridge) => JSON.parse(mem.files()["config.json"]) as AppConfig;
const card = () => document.querySelector<HTMLElement>('[data-card="pdf"]')!;
const slotRow = (slot: string) => card().querySelector<HTMLElement>(`[data-pdf-slot="${slot}"]`)!;

async function openSettings() {
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  openTabId("pdfs");
  await waitFor(() => expect(document.querySelector('[data-card="pdf"]')).not.toBeNull());
}

async function pick(slot: string, name: string, bytes: Uint8Array) {
  fireEvent.click(slotRow(slot).querySelector("button")!);
  // The picker input is made for this pick, outside the Settings view.
  const input = document.querySelector<HTMLInputElement>(`body > input[type="file"][data-pdf-picker="${slot}"]`)!;
  expect(input.closest('[data-view="settings"]')).toBeNull();
  const file = new File([bytes as Uint8Array<ArrayBuffer>], name, { type: "application/pdf" });
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } });
  });
  await settle();
  await settle();
}

describe("US-016 pick a slide PDF", () => {
  test("US-016-AC1: Settings shows the four slots, each with its file name and picked date, or [choose .pdf]", async () => {
    await renderPdfShell({ "btb-zikir": { file: "btb-zikir-1.pdf", bytes: fakePdf(2), originalName: "Zikir week 48.pdf", picked: "2026-11-30T09:00:00.000Z" } });
    await openSettings();
    const rows = Array.from(card().querySelectorAll<HTMLElement>("[data-pdf-slot]"));
    expect(rows.map((r) => r.querySelector("[data-pdf-slot-label]")?.textContent)).toEqual(["REMIND slides", "BTB pre-class zikir", "BTB post-class dua", "Hadrah Basaudan"]);
    expect(slotRow("remind").querySelector("[data-pdf-slot-file]")?.textContent).toBe("[choose .pdf]");
    expect(slotRow("btb-dua").querySelector("[data-pdf-slot-file]")?.textContent).toBe("[choose .pdf]");
    expect(slotRow("btb-zikir").querySelector("[data-pdf-slot-file]")?.textContent).toBe("Zikir week 48.pdf · 30 Nov 2026");
    expect(card().querySelectorAll("button")).toHaveLength(4);
    // No hidden control inside Settings; "Choose…" opens a picker filtered to PDFs.
    expect(card().querySelectorAll("input")).toHaveLength(0);
    act(() => void fireEvent.click(slotRow("btb-dua").querySelector("button")!));
    const picker = document.querySelector<HTMLInputElement>('input[data-pdf-picker="btb-dua"]')!;
    expect(picker.type).toBe("file");
    expect(picker.accept).toBe(".pdf,application/pdf");
  });

  test("US-016-AC2: picking a file copies it into the store, then records the slot with the copy's name, the original name and the date", async () => {
    const { mem } = await renderPdfShell();
    await openSettings();
    await pick("remind", "REMIND 2026-12.pdf", fakePdf(3));
    await waitFor(() => expect(saved(mem).pdf.slots.remind).toBeDefined());
    const record = saved(mem).pdf.slots.remind!;
    expect(record).toEqual({ file: expect.stringMatching(/^remind-\d+\.pdf$/), originalName: "REMIND 2026-12.pdf", picked: "2026-12-03T10:00:00.000Z" });
    expect(Array.from(mem.pdfFiles()[record.file])).toEqual(Array.from(fakePdf(3)));
    // The copy completed before the slot was recorded.
    const order = mem.mutations.filter((m) => m === "pdfSave" || m === "configSave");
    expect(order.indexOf("pdfSave")).toBeLessThan(order.lastIndexOf("configSave"));
    expect(slotRow("remind").querySelector("[data-pdf-slot-file]")?.textContent).toBe("REMIND 2026-12.pdf · 3 Dec 2026");
  });

  test("US-016-AC2: a copy killed midway leaves the slot's previous file and record unchanged", async () => {
    const before = { file: "remind-1.pdf", bytes: fakePdf(2), originalName: "Old.pdf", picked: "2026-11-30T09:00:00.000Z" };
    const { mem } = await renderPdfShell({ remind: before });
    await openSettings();
    const configBefore = mem.files()["config.json"];
    mem.killNextPdfCopy();
    await pick("remind", "New.pdf", fakePdf(5));
    expect(mem.files()["config.json"]).toBe(configBefore);
    expect(Array.from(mem.pdfFiles()["remind-1.pdf"])).toEqual(Array.from(before.bytes));
    expect(card().querySelector('[role="alert"]')?.textContent).toContain("Code PDF-SAVE.");
    expect(slotRow("remind").querySelector("[data-pdf-slot-file]")?.textContent).toBe("Old.pdf · 30 Nov 2026");
  });

  test("US-016-AC3: a file that is not a readable PDF is refused with PDF-INVALID and the slot is unchanged", async () => {
    const { mem } = await renderPdfShell({ remind: { file: "remind-1.pdf", bytes: fakePdf(2), originalName: "Old.pdf" } });
    await openSettings();
    const configBefore = mem.files()["config.json"];
    for (const [name, bytes] of [
      ["photo.pdf", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])],
      ["broken.pdf", new TextEncoder().encode("%PDF-1.7 truncated")],
    ] as const) {
      await pick("remind", name, bytes);
      expect(card().querySelector('[role="alert"]')?.textContent).toBe("This file is not a PDF the app can open. Code PDF-INVALID.");
      expect(mem.files()["config.json"]).toBe(configBefore);
    }
    expect(mem.mutations.filter((m) => m === "pdfSave")).toHaveLength(0);
    expect(Object.keys(mem.pdfFiles())).toEqual(["remind-1.pdf"]);
  });

  test("US-016-AC4: picking a new file while that slot is live does not change the live content; the next Send uses it", async () => {
    const { mem } = await renderPdfShell({ remind: { file: "remind-1.pdf", bytes: fakePdf(2), originalName: "Old.pdf" } });
    openPdfItem("REVAMP", "REMIND");
    await waitFor(() => expect(counter()).toBe("1 / 2"));
    const sendButton = () => screen.getByRole("button", { name: "Send to screen" }) as HTMLButtonElement;
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    act(() => fireEvent.click(sendButton()));
    const live = structuredClone(mem.snapshot());
    expect(live).toMatchObject({ live: { kind: "pdf", payload: { pageCount: 2 } } });
    await openSettings();
    await pick("remind", "New.pdf", fakePdf(6));
    await waitFor(() => expect(saved(mem).pdf.slots.remind?.originalName).toBe("New.pdf"));
    expect(mem.snapshot()).toEqual(live);
    // Back to the item: the new file is shown and the next Send uses it.
    act(() => fireEvent.click(screen.getByRole("button", { name: "Home" })));
    openPdfItem("REVAMP", "REMIND");
    await waitFor(() => expect(counter()).toBe("1 / 6"));
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    act(() => fireEvent.click(sendButton()));
    expect(mem.snapshot()).toMatchObject({ live: { kind: "pdf", payload: { pageCount: 6, page: 1, pages: [1, 2, 3, 4, 5, 6].map(fakePageImage) } } });
  });
});
