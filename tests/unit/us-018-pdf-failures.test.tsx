// @vitest-environment jsdom
// US-018 PDF failures on the shipped shell; pdf.js is replaced by a fake (no canvas in jsdom).
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { fakePageImage, fakePdf } from "./helpers/fake-pdf";
import { counter, openPdfItem, pdfState, renderPdfShell, stageImage } from "./helpers/pdf-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

const LIVE_SEED = {
  audience: "live",
  live: { kind: "slides", title: "Earlier", payload: { images: ["https://images.squarespace-cdn.com/a/One.png"], index: 0 } },
  keyboard: "on",
  idleScreen: "revamp",
};
const alert = () => document.querySelector("[data-pdf-error]")?.textContent ?? null;
const send = () => screen.getByRole("button", { name: "Send to screen" }) as HTMLButtonElement;

describe("US-018 PDF failures", () => {
  test("US-018-AC1: an empty slot shows PDF-NONE with the slot name and a button to Settings", async () => {
    const { mem } = await renderPdfShell();
    openPdfItem("REVAMP", "REMIND");
    await waitFor(() => expect(pdfState()).toBe("error"));
    expect(alert()).toBe("No PDF chosen for REMIND slides. Choose one in Settings. Code PDF-NONE.");
    expect(mem.logLines().filter((l) => l.includes("PDF-NONE"))).toHaveLength(1);
    act(() => fireEvent.click(screen.getByRole("button", { name: "Open Settings" })));
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("settings");
  });

  test("US-018-AC1: a BTB slot names itself the same way", async () => {
    await renderPdfShell();
    openPdfItem("BTB", "POST-CLASS DUA");
    await waitFor(() => expect(pdfState()).toBe("error"));
    expect(alert()).toBe("No PDF chosen for BTB post-class dua. Choose one in Settings. Code PDF-NONE.");
  });

  test("US-018-AC2: a recorded copy that is missing shows PDF-MISSING", async () => {
    await renderPdfShell({ remind: { file: "remind-3.pdf" } });
    openPdfItem("REVAMP", "REMIND");
    await waitFor(() => expect(pdfState()).toBe("error"));
    expect(alert()).toBe("The saved PDF could not be opened. Choose it again in Settings. Code PDF-MISSING.");
  });

  test("US-018-AC2: a recorded copy that pdf.js cannot read shows PDF-MISSING", async () => {
    await renderPdfShell({ remind: { file: "remind-3.pdf", bytes: new TextEncoder().encode("%PDF-1.7 broken") } });
    openPdfItem("REVAMP", "REMIND");
    await waitFor(() => expect(pdfState()).toBe("error"));
    expect(alert()).toContain("Code PDF-MISSING.");
  });

  test("US-018-AC3: a page that fails to render shows a PDF-PAGE placeholder and the other pages still work", async () => {
    const { mem } = await renderPdfShell({ remind: { file: "remind-1.pdf", bytes: fakePdf(4, { fail: 2 }) } });
    openPdfItem("REVAMP", "REMIND");
    await waitFor(() => expect(counter()).toBe("1 / 4"));
    act(() => fireEvent.click(screen.getByRole("button", { name: "Next slide" })));
    await waitFor(() => expect(document.querySelector("[data-slide-stage]")?.textContent).toBe("This page of the PDF could not be shown. Code PDF-PAGE."));
    expect(stageImage()).toBeNull();
    act(() => fireEvent.click(screen.getByRole("button", { name: "Next slide" })));
    await waitFor(() => expect(stageImage()).toBe(fakePageImage(3)));
    expect(mem.logLines().filter((l) => l.includes("PDF-PAGE"))).toHaveLength(1);
  });

  test("US-018-AC4: Send to screen is disabled in all three failure states, and presenting state is untouched", async () => {
    const cases: [Parameters<typeof renderPdfShell>[0], () => Promise<void>][] = [
      [{}, () => waitFor(() => expect(pdfState()).toBe("error"))],
      [{ remind: { file: "remind-3.pdf" } }, () => waitFor(() => expect(pdfState()).toBe("error"))],
      [
        { remind: { file: "remind-1.pdf", bytes: fakePdf(3, { fail: 1 }) } },
        () => waitFor(() => expect(document.querySelector("[data-slide-stage]")?.textContent).toContain("Code PDF-PAGE.")),
      ],
    ];
    for (const [slots, reached] of cases) {
      const { mem, published, unmount } = await renderPdfShell(slots, { seed: LIVE_SEED });
      const before = mem.snapshot();
      const count = published.length;
      openPdfItem("REVAMP", "REMIND");
      await reached();
      expect(send().disabled).toBe(true);
      act(() => fireEvent.click(send()));
      expect(mem.snapshot()).toEqual(before);
      expect(published.length).toBe(count);
      unmount();
    }
  });
});
