// @vitest-environment jsdom
// Session 21 (recovery of the intermittent US-016-AC4 failure, CI run 47446164091).
//
// Root cause: "Send to screen" (`src/presenting/SendToScreen.tsx`) set its press handler in a
// passive effect, which React runs in a later task than the commit that shows the enabled
// button. A press that landed in between (the button already enabled in the DOM) called the
// initial no-op handler: Send was pressable and did nothing, so nothing went live. Under load
// the unit test's click fell in that gap about once in a hundred runs.
//
// Here React runs as in the browser (not inside `act`) and the button is pressed at the very
// commit that enables it, before React's next task: deterministic, every run.
import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { fakePageImage, fakePdf } from "./helpers/fake-pdf";
import { openPdfItem, renderPdfShell } from "./helpers/pdf-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

type Global = typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

afterEach(() => {
  (globalThis as Global).IS_REACT_ACT_ENVIRONMENT = true;
});

/** Presses "Send to screen" in the microtask after the commit that first shows it enabled. */
function pressWhenEnabled() {
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      const button = document.querySelector<HTMLButtonElement>("[data-send-to-screen] button");
      if (!button || button.disabled) return;
      observer.disconnect();
      fireEvent.click(button);
      resolve();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  });
}

describe("S21 Send is never pressable while it does nothing", () => {
  test("US-016-AC4: Send pressed in the same moment it becomes available sends the slot's PDF", async () => {
    const { mem } = await renderPdfShell({ remind: { file: "remind-1.pdf", bytes: fakePdf(2), originalName: "Old.pdf" } });
    const pressed = pressWhenEnabled();
    openPdfItem("REVAMP", "REMIND");
    // The PDF opens and its pages are drawn from here on, scheduled by React as in the browser.
    (globalThis as Global).IS_REACT_ACT_ENVIRONMENT = false;
    await pressed;
    await waitFor(() => expect(mem.snapshot()).toMatchObject({ live: { kind: "pdf", payload: { slot: "remind", pageCount: 2, page: 1, pages: [1, 2].map(fakePageImage) } } }));
  });
});
