// @vitest-environment jsdom
// Session 23. No PRD criterion: Alfian's request, 10 December 2026: "i would also like a slide
// counter [in the live preview] ... it helps when i am scrolling next and i know how many more
// slides there are" and "a small tooltip to guide new users to use the arrow keys, or scroll in
// the live preview for things that needed scrolling". Both are host UI only: nothing is published.
import { afterEach, describe, expect, test } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { fixture, liveState, view, type FixtureKind } from "./helpers/presenting";
import { publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";
import { liveHint, livePosition } from "../../src/presenting/position";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { resetLivePanel } from "../../src/host/preview/panel-state";
import type { LiveContent, PresentingState } from "../../src/presenting/types";

afterEach(() => {
  resetFixtures();
  resetLivePanel();
});

const P = PRESENTING_STRINGS.panel;
const counter = () => document.querySelector("[data-live-panel] [data-live-position]");
const hint = () => document.querySelector("[data-live-panel] [data-live-hint]");
const key = (k: string) => act(() => void fireEvent.keyDown(window, { key: k }));

function withPayload(kind: FixtureKind, change: Record<string, unknown>): LiveContent {
  const live = fixture(kind);
  Object.assign(live.payload, change);
  return live;
}

describe("live position (pure)", () => {
  test("slides count from the 0-based index: first, middle and last of the list", () => {
    expect(livePosition(fixture("slides"))).toEqual({ n: 1, total: 3, unit: "slide" });
    expect(livePosition(withPayload("slides", { index: 1 }))).toEqual({ n: 2, total: 3, unit: "slide" });
    expect(livePosition(withPayload("slides", { index: 2 }))).toEqual({ n: 3, total: 3, unit: "slide" });
  });

  test("a PDF counts its 1-based page; a bundled section counts within the section, not the whole PDF", () => {
    expect(livePosition(withPayload("pdf", { page: 2 }))).toEqual({ n: 2, total: 3, unit: "slide" });
    const section: LiveContent = { kind: "pdf", title: "Fixture qasidah", payload: { source: "qasidah", firstPage: 169, pageCount: 4, page: 3, pages: ["a", "b", "c", "d"] } };
    expect(livePosition(section)).toEqual({ n: 3, total: 4, unit: "slide" });
  });

  test("Quran counts audience pages from its 0-based page", () => {
    expect(livePosition(fixture("quran"))).toEqual({ n: 1, total: 2, unit: "page" });
    expect(livePosition(withPayload("quran", { page: 1 }))).toEqual({ n: 2, total: 2, unit: "page" });
  });

  test("content with no pages has no position: text, a screenshot, nothing live", () => {
    expect(livePosition(fixture("text"))).toBeNull();
    expect(livePosition(fixture("image"))).toBeNull();
    expect(livePosition(null)).toBeNull();
  });

  test("an empty list has no position instead of 1 / 0", () => {
    expect(livePosition(withPayload("slides", { images: [], index: 0 }))).toBeNull();
  });
});

describe("live hint (pure)", () => {
  const state = (kind: FixtureKind, change: Partial<PresentingState> = {}): PresentingState => ({ ...liveState(kind), ...change });

  test("paged content names the arrow keys; text names scrolling over the preview and the keys", () => {
    for (const kind of ["slides", "pdf", "quran"] as const) expect(liveHint(state(kind))).toBe(P.hintPaged);
    expect(liveHint(state("text"))).toBe(P.hintScroll);
  });

  test("no hint when nothing can be driven: a screenshot, idle, or the presenting keyboard off", () => {
    expect(liveHint(state("image"))).toBeNull();
    expect(liveHint({ audience: "idle", live: null, keyboard: "on" })).toBeNull();
    expect(liveHint(state("slides", { keyboard: "off" }))).toBeNull();
    expect(liveHint(state("text", { keyboard: "off" }))).toBeNull();
  });

  test("black keeps the hint: the keys still drive the content behind it", () => {
    expect(liveHint(liveState("slides", "black"))).toBe(P.hintPaged);
  });
});

describe("live preview panel: counter and hint", () => {
  test("live slides show the counter under the preview and it follows Next and Previous", async () => {
    await renderPresentingShell({ seed: view(liveState("slides")) });
    expect(counter()?.textContent).toBe("1 / 3");
    key("ArrowRight");
    expect(counter()?.textContent).toBe("2 / 3");
    key("ArrowRight");
    expect(counter()?.textContent).toBe("3 / 3");
    key("ArrowRight");
    expect(counter()?.textContent).toBe("3 / 3");
    key("ArrowLeft");
    expect(counter()?.textContent).toBe("2 / 3");
  });

  test("the counter has an accessible name saying what it counts", async () => {
    await renderPresentingShell({ seed: view(liveState("pdf")) });
    expect(counter()?.getAttribute("aria-label")).toBe("Slide 1 of 3");
  });

  test("live Quran counts pages, not slides, in the accessible name", async () => {
    await renderPresentingShell({ seed: view(liveState("quran")) });
    expect(counter()?.textContent).toBe("1 / 2");
    expect(counter()?.getAttribute("aria-label")).toBe("Page 1 of 2");
  });

  test("live text shows no counter and the scroll hint; a screenshot shows neither", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("text")) });
    expect(counter()).toBeNull();
    expect(hint()?.textContent).toBe(P.hintScroll);
    shell.unmount();
    await renderPresentingShell({ seed: view(liveState("image")) });
    expect(document.querySelector("[data-live-panel]")).not.toBeNull();
    expect(counter()).toBeNull();
    expect(hint()).toBeNull();
  });

  test("the hint goes when the presenting keyboard is turned off and returns when it is on; the counter stays", async () => {
    await renderPresentingShell({ seed: view(liveState("slides")) });
    expect(hint()?.textContent).toBe(P.hintPaged);
    const toggle = document.querySelector<HTMLButtonElement>("[data-keyboard-toggle]")!;
    fireEvent.click(toggle);
    expect(hint()).toBeNull();
    expect(counter()?.textContent).toBe("1 / 3");
    fireEvent.click(toggle);
    expect(hint()?.textContent).toBe(P.hintPaged);
  });

  test("counter and hint are host only: the published view holds neither", async () => {
    const { mem } = await renderPresentingShell({ seed: view(liveState("slides")) });
    const n = publishes(mem);
    key("ArrowRight");
    expect(publishes(mem)).toBe(n + 1);
    expect(JSON.stringify(mem.snapshot())).not.toMatch(/hint|position|arrow keys/i);
  });
});
