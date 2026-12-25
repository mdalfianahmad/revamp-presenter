// @vitest-environment jsdom
// Session 34, Alfian's request of 25 December 2026: after Send the live preview is large and the
// private view small, with numbered slide thumbnails; opening something else swaps them back.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { liveState, view } from "./helpers/presenting";
import { fixtureContent, publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";
import { resetLivePanel, setMainPane } from "../../src/host/preview/panel-state";
import { SlideViewer } from "../../src/slides/SlideViewer";
import { render, act } from "@testing-library/react";
import { AUDIENCE_REFERENCE, fitPreview } from "../../src/presenting/limits";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";

const scrolled: string[] = [];
beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.getAttribute("data-thumb-index") ?? "");
  };
});
afterEach(() => {
  cleanup();
  resetFixtures();
  resetLivePanel();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const pane = () => document.querySelector("[data-main-pane]")?.getAttribute("data-main-pane");
const click = (selector: string) => fireEvent.click(document.querySelector(selector)!);
const openItem = () => {
  for (const name of ["REVAMP", "READ"]) fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(document.querySelector("button.list-row:not([disabled])")!);
};
const send = () => click("[data-send-to-screen] button");

describe("live and private view swap", () => {
  test("US-032-AC5: Send makes the live preview large and keeps the private view's own state", async () => {
    await renderPresentingShell();
    openItem();
    click("[data-host-change]");
    expect(pane()).toBe("browse");
    send();
    expect(pane()).toBe("live");
    expect(document.querySelector("[data-host-step]")?.getAttribute("data-host-step")).toBe("1");
    expect(document.querySelectorAll("[data-preview]")).toHaveLength(1);
  });

  test("US-032-AC5: a collapsed preview stays collapsed after Send, and Stop always returns to the full private view", async () => {
    await renderPresentingShell();
    openItem();
    send();
    click("[data-live-panel-toggle]");
    expect(pane()).toBe("browse");
    send();
    expect(pane()).toBe("browse");
    expect(document.querySelector("[data-live-panel]")).toBeNull();
    click("[data-live-panel-toggle]");
    expect(pane()).toBe("browse");
    send();
    expect(pane()).toBe("live");
    click('[data-rail="present"]');
    expect(pane()).toBe("browse");
  });

  test("US-032-AC5: a page change on the live content is not a Send and swaps nothing", async () => {
    await renderPresentingShell({ seed: view(liveState("slides")) });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(pane()).toBe("browse");
  });

  test("US-032-AC6: opening another view gives the large area back to the private view", async () => {
    await renderPresentingShell();
    openItem();
    send();
    click('[data-rail="home"]');
    expect(pane()).toBe("browse");
    expect(document.querySelector("[data-live-panel]")).not.toBeNull();
  });

  test("US-032-AC7: the swap button swaps both ways, publishes nothing and changes no audience state", async () => {
    fixtureContent.page = "slides";
    const { mem } = await renderPresentingShell({ seed: view(liveState("slides")) });
    const before = mem.snapshot();
    const n = publishes(mem);
    const button = () => document.querySelector<HTMLButtonElement>("[data-live-swap]")!;
    expect(button().textContent).toBe(PRESENTING_STRINGS.panel.liveLarge);
    fireEvent.click(button());
    expect(pane()).toBe("live");
    expect(button().textContent).toBe(PRESENTING_STRINGS.panel.browseLarge);
    fireEvent.click(button());
    expect(pane()).toBe("browse");
    expect(publishes(mem)).toBe(n);
    expect(mem.snapshot()).toEqual(before);
  });

  test("US-032-AC2: the large preview is the biggest 16:9 box that fits, whole pixels, never zero", () => {
    expect(fitPreview(1000, 1000)).toEqual({ width: 992, height: 558 });
    expect(fitPreview(2000, 450)).toEqual({ width: 800, height: 450 });
    const none = fitPreview(0, 0);
    expect(none.width * AUDIENCE_REFERENCE.height).toBe(none.height * AUDIENCE_REFERENCE.width);
    expect(none.width).toBeGreaterThan(0);
  });
});

describe("numbered thumbnails in the small private view", () => {
  const viewer = () => render(<SlideViewer count={5} renderSlide={(i) => <p>{`slide ${i}`}</p>} renderThumb={() => <i />} sendContent={null} initialIndex={3} />);
  const numbers = () => Array.from(document.querySelectorAll("[data-thumb-number]"), (e) => e.textContent);

  test("US-032-AC8: every thumbnail is numbered while small, none is while large, and the chosen one is brought into view at the swap", () => {
    viewer();
    expect(numbers()).toEqual([]);
    scrolled.length = 0;
    act(() => setMainPane("live"));
    expect(numbers()).toEqual(["1", "2", "3", "4", "5"]);
    expect(scrolled).toEqual(["3"]);
    fireEvent.click(document.querySelector('[data-thumb-index="1"]')!);
    expect(document.querySelector("[data-slide-counter]")?.textContent).toBe("2 / 5");
    expect(document.querySelector('[data-thumb-index="1"]')?.getAttribute("aria-current")).toBe("true");
    act(() => setMainPane("browse"));
    expect(numbers()).toEqual([]);
    expect(document.querySelector("[data-slide-counter]")?.textContent).toBe("2 / 5");
  });
});
