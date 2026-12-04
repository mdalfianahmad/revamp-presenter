// @vitest-environment jsdom
// US-017 PDF slide view on the shipped shell; pdf.js is replaced by a fake (no canvas in jsdom).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { fakePageImage, fakePdf, rendered } from "./helpers/fake-pdf";
import { counter, openPdfItem, pdfState, renderPdfShell, stageImage } from "./helpers/pdf-shell";

vi.mock("../../src/pdf/pdfjs", () => import("./helpers/fake-pdf"));

type Entry = { target: Element; cb: IntersectionObserverCallback; obs: IntersectionObserver };
let observed: Entry[] = [];
class FakeObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(target: Element) {
    observed.push({ target, cb: this.cb, obs: this as unknown as IntersectionObserver });
  }
  unobserve() {}
  disconnect() {
    observed = observed.filter((o) => o.cb !== this.cb);
  }
  takeRecords() {
    return [];
  }
}
function showThumbs(indexes: number[]) {
  const thumbs = Array.from(document.querySelectorAll("[data-thumb]"));
  act(() => {
    for (const i of indexes) for (const o of observed.filter((x) => thumbs[i].contains(x.target))) {
      o.cb([{ target: o.target, isIntersecting: true, intersectionRatio: 1 } as unknown as IntersectionObserverEntry], o.obs);
    }
  });
}
beforeEach(() => {
  observed = [];
  rendered.length = 0;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
});
afterEach(() => {
  // Teardown order only (orchestrator ruling E2): unmount the view before removing the stand-in.
  // The setup file's cleanup runs after this hook (Vitest runs afterEach hooks in stack order), so
  // a thumbnail effect still pending at the end of a test ran in that gap and called the missing
  // global (`IntersectionObserver is not defined`, seen on CI run 47254815144).
  cleanup();
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

const button = (name: string) => screen.getByRole("button", { name });
const thumbs = () => Array.from(document.querySelectorAll<HTMLButtonElement>("[data-thumb]"));
const key = (k: string) => act(() => void fireEvent.keyDown(document.body, { key: k }));

async function openRemind(pages = 5, options: Parameters<typeof fakePdf>[1] = {}) {
  const shell = await renderPdfShell({ remind: { file: "remind-1.pdf", bytes: fakePdf(pages, options) } });
  openPdfItem("REVAMP", "REMIND");
  await waitFor(() => expect(counter()).toBe(`1 / ${pages}`));
  return shell;
}

describe("US-017 PDF slide view", () => {
  test("US-017-AC1: one page at a time on a black stage, with the counter, previous, next and thumbnail strip", async () => {
    await openRemind(5);
    expect(pdfState()).toBe("ready");
    expect(document.querySelector("[data-slide-stage]")?.getAttribute("data-stage")).toBe("black");
    await waitFor(() => expect(stageImage()).toBe(fakePageImage(1)));
    expect(document.querySelectorAll("[data-slide-stage] img")).toHaveLength(1);
    expect(thumbs().map((t) => t.getAttribute("aria-label"))).toEqual(["Slide 1", "Slide 2", "Slide 3", "Slide 4", "Slide 5"]);
    act(() => fireEvent.click(button("Next slide")));
    expect(counter()).toBe("2 / 5");
    await waitFor(() => expect(stageImage()).toBe(fakePageImage(2)));
    act(() => fireEvent.click(button("Previous slide")));
    act(() => fireEvent.click(button("Previous slide")));
    expect(counter()).toBe("1 / 5");
    act(() => fireEvent.click(thumbs()[4]));
    act(() => fireEvent.click(button("Next slide")));
    key("ArrowRight");
    expect(counter()).toBe("5 / 5");
  });

  test("US-017-AC1: the PDF view uses the same slide viewer as US-012", async () => {
    await openRemind(3);
    expect(document.querySelector("[data-slide-viewer]")).not.toBeNull();
    expect(document.querySelector("[data-thumb-strip]")).not.toBeNull();
  });

  test("US-017-AC3: Send to screen sends kind pdf with the slot and the page shown", async () => {
    const { mem } = await openRemind(4);
    act(() => fireEvent.click(thumbs()[2]));
    await waitFor(() => expect((button("Send to screen") as HTMLButtonElement).disabled).toBe(false));
    act(() => fireEvent.click(button("Send to screen")));
    expect(mem.snapshot()).toMatchObject({
      audience: "live",
      live: { kind: "pdf", title: "REMIND", payload: { slot: "remind", pageCount: 4, page: 3, pages: [1, 2, 3, 4].map(fakePageImage) } },
    });
    // A later change in the host view does not reach the audience.
    act(() => fireEvent.click(thumbs()[0]));
    expect(mem.snapshot()).toMatchObject({ live: { payload: { page: 3 } } });
  });

  test("US-017-AC4: a 100-page PDF opens and reaches page 100, and thumbnails render only once in view", async () => {
    await openRemind(100);
    // Each thumbnail starts watching for itself in an effect, which can run after the commit
    // that shows the counter (it did on CI for US-012-AC6): wait until all 100 watch.
    await waitFor(() => expect(observed).toHaveLength(100));
    expect(thumbs()).toHaveLength(100);
    const loaded = () => thumbs().filter((t) => t.querySelector('[data-thumb-loaded="true"]')).length;
    expect(loaded()).toBe(0);
    showThumbs([0, 1, 2]);
    expect(loaded()).toBe(3);
    act(() => fireEvent.click(thumbs()[98]));
    act(() => fireEvent.click(button("Next slide")));
    expect(counter()).toBe("100 / 100");
    await waitFor(() => expect(stageImage()).toBe(fakePageImage(100)));
    expect(thumbs()[60].querySelector("img")).toBeNull();
    showThumbs([60]);
    expect(loaded()).toBe(4);
  });
});
