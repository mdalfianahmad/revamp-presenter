// Session 5: the shipped shell with slide PDFs in the bridge's store and slots in config.
import { act, fireEvent, screen } from "@testing-library/react";
import type { PdfSlot } from "../../../src/config/schema";
import { renderPagesShell, type PagesShellOptions } from "./pages-shell";

export interface SlotSetup {
  file: string;
  bytes?: Uint8Array;
  originalName?: string;
  picked?: string;
}

export async function renderPdfShell(slots: Partial<Record<PdfSlot, SlotSetup>> = {}, options: PagesShellOptions = {}) {
  const pdfFiles: Record<string, Uint8Array> = {};
  for (const s of Object.values(slots)) if (s?.bytes) pdfFiles[s.file] = s.bytes;
  return renderPagesShell({
    ...options,
    pdfFiles,
    edit: (c) => {
      for (const [slot, s] of Object.entries(slots)) {
        if (s) c.pdf.slots[slot as PdfSlot] = { file: s.file, originalName: s.originalName ?? `${slot}.pdf`, picked: s.picked ?? "2026-11-30T09:00:00.000Z" };
      }
      options.edit?.(c);
    },
  });
}

const click = (name: string) => act(() => void fireEvent.click(screen.getByRole("button", { name })));

/** Home, then the hub, then the PDF tile. */
export function openPdfItem(hub: string, item: string) {
  click(hub);
  click(item);
}

export const pdfState = () => document.querySelector("[data-pdf-state]")?.getAttribute("data-pdf-state");
export const counter = () => document.querySelector("[data-slide-counter]")?.textContent;
export const stageImage = () => document.querySelector<HTMLImageElement>("[data-slide-stage] img")?.getAttribute("src") ?? null;
export const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
