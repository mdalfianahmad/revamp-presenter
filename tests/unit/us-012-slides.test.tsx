// @vitest-environment jsdom
// US-012 slides view, on the shipped host shell with the saved fixture page.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { DOA_JSON, jsonPage, openItem, pageNode, renderPagesShell } from "./helpers/pages-shell";
import { extractPage } from "../../src/pages/extract";
import { CONTENT_IMAGE_HOST } from "../../src/pages/url";

const URL_A = "https://www.example.test/doa";
const DOA = extractPage(DOA_JSON, "application/json")!;

// IntersectionObserver is not in jsdom: a controllable stand-in (the real one is exercised in
// Chromium and WebKit by tests/browser/us-012-slides.spec.ts).
type Entry = { target: Element; cb: IntersectionObserverCallback; obs: IntersectionObserver };
let observed: Entry[] = [];
class FakeObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(target: Element) {
    observed.push({ target, cb: this.cb, obs: this as unknown as IntersectionObserver });
  }
  unobserve(target: Element) {
    observed = observed.filter((o) => o.target !== target);
  }
  disconnect() {
    observed = observed.filter((o) => o.cb !== this.cb);
  }
  takeRecords() {
    return [];
  }
}
/** Report the thumbnails at these 0-based positions as scrolled into view. */
function showThumbs(indexes: number[]) {
  const thumbs = Array.from(document.querySelectorAll("[data-thumb]"));
  act(() => {
    for (const i of indexes) {
      const target = thumbs[i];
      for (const o of observed.filter((x) => x.target === target || target.contains(x.target))) {
        o.cb([{ target: o.target, isIntersecting: true, intersectionRatio: 1 } as unknown as IntersectionObserverEntry], o.obs);
      }
    }
  });
}

beforeEach(() => {
  observed = [];
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
});
afterEach(() => {
  // Teardown order only (orchestrator ruling E2): unmount the view before removing the stand-in.
  // The setup file's cleanup runs after this hook (Vitest runs afterEach hooks in stack order), so
  // a thumbnail effect still pending at the end of a test ran in that gap and called the missing
  // global (`IntersectionObserver is not defined`, seen under full-suite load).
  cleanup();
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

const counter = () => document.querySelector("[data-slide-counter]")?.textContent;
const mainImage = () => document.querySelector<HTMLImageElement>("[data-slide-stage] img")?.getAttribute("src") ?? null;
const thumbs = () => Array.from(document.querySelectorAll<HTMLButtonElement>("[data-thumb]"));
const thumbImages = () => thumbs().map((t) => t.querySelector("img")?.getAttribute("src") ?? null);
const key = (k: string) => act(() => void fireEvent.keyDown(document.body, { key: k }));
const button = (name: string) => screen.getByRole("button", { name });
/**
 * Synchronisation only (orchestrator ruling E2): wait until the view's "Send to screen" has
 * finished mounting. Its press handler is set in an effect; a click that lands after the commit
 * but before React runs that effect does nothing (seen under full-suite load). The rail Present
 * button is enabled by the same effect pass, so once it is enabled the press handler is set.
 */
const sendMounted = () => waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));

async function openDoa(extra: Parameters<typeof renderPagesShell>[0] = {}) {
  const shell = await renderPagesShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, DOA_JSON), ...extra });
  openItem("Page a");
  await waitFor(() => expect(counter()).toBe("1 / 9"));
  // Synchronisation only (orchestrator ruling E2): the counter shows at the commit, but the view
  // registers Left/Right and each thumbnail starts watching in effects React may run later (seen
  // under full-suite load: two ArrowRight presses in that gap were lost). The thumbnails' effects
  // run in the same pass as the key registration, so once all of them watch, the keys work.
  await waitFor(() => expect(observed).toHaveLength(DOA.images.length));
  return shell;
}

describe("US-012 slides view", () => {
  test("US-012-AC1: shows the current slide, the counter n / total, previous and next, and a thumbnail strip", async () => {
    await openDoa();
    expect(mainImage()).toBe(DOA.images[0]);
    expect(counter()).toBe("1 / 9");
    expect(button("Previous slide")).toBeTruthy();
    expect(button("Next slide")).toBeTruthy();
    expect(thumbs().map((t) => t.getAttribute("aria-label"))).toEqual(Array.from({ length: 9 }, (_, i) => `Slide ${i + 1}`));
  });

  test("US-012-AC1: clicking a thumbnail selects that slide", async () => {
    await openDoa();
    act(() => fireEvent.click(thumbs()[4]));
    expect(counter()).toBe("5 / 9");
    expect(mainImage()).toBe(DOA.images[4]);
    expect(thumbs()[4].getAttribute("aria-current")).toBe("true");
    expect(thumbs().filter((t) => t.getAttribute("aria-current") === "true")).toHaveLength(1);
  });

  test("US-012-AC1: next and previous step one slide", async () => {
    await openDoa();
    act(() => fireEvent.click(button("Next slide")));
    act(() => fireEvent.click(button("Next slide")));
    expect(counter()).toBe("3 / 9");
    act(() => fireEvent.click(button("Previous slide")));
    expect(counter()).toBe("2 / 9");
    expect(mainImage()).toBe(DOA.images[1]);
  });

  test("US-012-AC2: previous on slide 1 and next on the last slide do nothing and do not wrap", async () => {
    await openDoa();
    act(() => fireEvent.click(button("Previous slide")));
    key("ArrowLeft");
    expect(counter()).toBe("1 / 9");
    expect(mainImage()).toBe(DOA.images[0]);
    act(() => fireEvent.click(thumbs()[8]));
    act(() => fireEvent.click(button("Next slide")));
    key("ArrowRight");
    expect(counter()).toBe("9 / 9");
    expect(mainImage()).toBe(DOA.images[8]);
  });

  test("US-012-AC3: when not live, Left and Right change the host's slide", async () => {
    const { mem } = await openDoa();
    key("ArrowRight");
    key("ArrowRight");
    expect(counter()).toBe("3 / 9");
    key("ArrowLeft");
    expect(counter()).toBe("2 / 9");
    expect(mem.snapshot()).toMatchObject({ audience: "idle" });
  });

  test("US-012-AC3: while live with the presenting keyboard on, Left and Right do not change the host's slide", async () => {
    const { mem } = await openDoa();
    await sendMounted();
    act(() => fireEvent.click(button("Send to screen")));
    key("ArrowRight");
    expect(counter()).toBe("1 / 9");
    expect(mem.snapshot()).toMatchObject({ audience: "live", live: { payload: { index: 1 } } });
  });

  test("US-012-AC3: while live with the presenting keyboard off, Left and Right change the host's slide", async () => {
    const { mem } = await openDoa();
    await sendMounted();
    act(() => fireEvent.click(button("Send to screen")));
    act(() => fireEvent.click(screen.getByRole("button", { name: /keyboard/i })));
    expect(mem.snapshot()).toMatchObject({ keyboard: "off" });
    key("ArrowRight");
    key("ArrowRight");
    expect(counter()).toBe("3 / 9");
    expect(mem.snapshot()).toMatchObject({ live: { payload: { index: 0 } } });
  });

  test("US-012-AC4: Send to screen sends kind slides with the image list and the slide currently shown", async () => {
    const { mem } = await openDoa();
    act(() => fireEvent.click(thumbs()[3]));
    act(() => fireEvent.click(button("Send to screen")));
    expect(mem.snapshot()).toMatchObject({
      audience: "live",
      live: { kind: "slides", title: "Page a", payload: { images: DOA.images, index: 3 } },
    });
    // A later change in the host view does not reach the audience.
    act(() => fireEvent.click(thumbs()[6]));
    expect(mem.snapshot()).toMatchObject({ live: { payload: { index: 3 } } });
  });

  test("US-012-AC5: an image that fails to load shows the SLIDE-IMG placeholder, and the other slides still work", async () => {
    const { mem } = await openDoa();
    act(() => fireEvent.click(thumbs()[2]));
    const img = document.querySelector("[data-slide-stage] img")!;
    act(() => void fireEvent.error(img));
    expect(document.querySelector("[data-slide-stage]")?.textContent).toBe("Slide 3 could not be loaded. Code SLIDE-IMG.");
    expect(document.querySelector("[data-slide-stage] img")).toBeNull();
    expect(mem.logLines().filter((l) => l.includes("SLIDE-IMG"))).toHaveLength(1);
    act(() => fireEvent.click(button("Next slide")));
    expect(counter()).toBe("4 / 9");
    expect(mainImage()).toBe(DOA.images[3]);
    act(() => fireEvent.click(button("Send to screen")));
    expect(mem.snapshot()).toMatchObject({ live: { kind: "slides", payload: { index: 3 } } });
    // Back on the broken slide, the placeholder is still there and still logged once.
    act(() => fireEvent.click(thumbs()[2]));
    expect(document.querySelector("[data-slide-stage]")?.textContent).toContain("Code SLIDE-IMG.");
    expect(mem.logLines().filter((l) => l.includes("SLIDE-IMG"))).toHaveLength(1);
  });

  test("US-012-AC6: with 100 slides, thumbnails outside the visible strip are not loaded until scrolled into view", async () => {
    const images = Array.from({ length: 100 }, (_, i) => `https://${CONTENT_IMAGE_HOST}/content/v1/x/Slide${i + 1}.PNG`);
    const body = JSON.stringify({ mainContent: images.map((u) => `<img src="${u}">`).join(""), collection: { title: "Hundred" } });
    await renderPagesShell({ items: [pageNode("h", URL_A)], pages: jsonPage(URL_A, body) });
    openItem("Page h");
    await waitFor(() => expect(counter()).toBe("1 / 100"));
    // Each thumbnail starts watching for itself in an effect, which can run after the commit
    // that shows the counter (it did on CI): wait until all 100 watch before scrolling.
    await waitFor(() => expect(observed).toHaveLength(100));
    expect(thumbs()).toHaveLength(100);
    expect(thumbImages().filter((s) => s !== null)).toEqual([]);
    showThumbs([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(thumbImages().slice(0, 8)).toEqual(images.slice(0, 8));
    expect(thumbImages().slice(8).filter((s) => s !== null)).toEqual([]);
    showThumbs([60]);
    expect(thumbImages()[60]).toBe(images[60]);
    expect(thumbImages().filter((s) => s !== null)).toHaveLength(9);
  });
});
