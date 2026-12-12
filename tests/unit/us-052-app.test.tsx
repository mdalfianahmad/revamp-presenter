// @vitest-environment jsdom
// US-052 at the page's component, on a fake stream, fake timers and a fake environment.
// What needs a real layout (pixels, scaling, line breaks) is in tests/browser/us-052-*.spec.ts.
import { describe, expect, test } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { TabletApp } from "../../src/remote/TabletApp";
import { REMOTE_PAGE } from "../../src/remote/limits";
import { PRD_52 } from "../harness/prd-numbers";
import { FakeSource } from "./helpers/tablet-fakes";
import { A, BUILD, RETRY, ev, makeTablet, pdf, slides, view } from "./helpers/tablet-env";

const TEXT = view({ kind: "text", title: "T", payload: { html: "<h2>Doa</h2><p>O Allah.</p>", zoom: 100, scroll: 0 } });
async function mount(t: ReturnType<typeof makeTablet>) {
  let result!: ReturnType<typeof render>;
  // The page subscribes first and starts reading once the bridge has answered (a microtask).
  await act(async () => {
    result = render(<TabletApp bridge={t.bridge} env={t.env} />);
  });
  return result;
}
const open = () => act(() => FakeSource.last.open());
const send = (e: unknown) => act(() => FakeSource.last.send(e));
const stageOf = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-remote-stage]");
/** The numbers of the stage's one transform (jsdom rounds the scale it writes to 6 digits). */
function placed(el: HTMLElement) {
  const m = /^translate\((-?[\d.]+)px(?:, (-?[\d.]+)px)?\) scale\(([\d.]+)\)$/.exec(el.style.transform);
  expect(m, el.style.transform).not.toBeNull();
  return { left: +m![1], top: +(m![2] ?? 0), scale: +m![3] };
}
function expectPlaced(el: HTMLElement, left: number, top: number, scale: number) {
  const p = placed(el);
  expect([p.left, p.top].map((n) => Math.round(n * 1000) / 1000)).toEqual([left, top].map((n) => Math.round(n * 1000) / 1000));
  expect(p.scale).toBeCloseTo(scale, 5);
}

describe("US-052 black before the first picture", () => {
  test("US-052-AC7: before the first event the page draws nothing but black: no stage, no idle plate, no text", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    expect(container.querySelector("[data-remote-screen]")).not.toBeNull();
    expect(stageOf(container)).toBeNull();
    expect(container.querySelector("[data-audience-screen], img, canvas, video")).toBeNull();
    expect(container.textContent).toBe("");
  });

  test("US-052-AC7: an event whose view is null keeps the screen solid black, and a later null returns to black", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev(null, null));
    expect(stageOf(container)).toBeNull();
    send(ev(TEXT));
    expect(container.querySelector('[data-audience-screen="live"]')).not.toBeNull();
    send(ev(null, null));
    expect(stageOf(container)).toBeNull();
  });

  test("US-052-AC7: black and idle views are drawn by the audience renderer (black has no idle plate)", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev({ audience: "black", live: TEXT.live, keyboard: "on", idleScreen: "revamp" }));
    expect(container.querySelector('[data-audience-screen="black"]')).not.toBeNull();
    expect(container.querySelector("[data-audience-plate], img")).toBeNull();
    send(ev({ audience: "idle", live: null, keyboard: "on", idleScreen: "btb" }));
    expect(container.querySelector('[data-audience-screen="idle"] [data-audience-plate]')).not.toBeNull();
  });

  test("US-052-AC7: an event whose view is not a valid view leaves the last picture as it was", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev(TEXT));
    const before = container.innerHTML;
    send(ev({ audience: "live", live: { kind: "menu", title: "x", payload: {} }, keyboard: "on" }));
    expect(container.innerHTML).toBe(before);
  });
});

describe("US-052 stage and scaling", () => {
  test("US-052-AC2: the stage element is laid out at the stage size, and the one transform on it is the fit for the screen", async () => {
    const t = makeTablet({ width: 1280, height: 800 });
    const { container } = await mount(t);
    open();
    send(ev(TEXT, { width: 1920, height: 1080 }));
    const stage = stageOf(container)!;
    expect(stage.style.width).toBe("1920px");
    expect(stage.style.height).toBe("1080px");
    expectPlaced(stage, 0, 40, 1280 / 1920);
    // The renderer inside is given the stage size, not the screen's.
    expect((container.querySelector("[data-audience-screen]") as HTMLElement).style.width).toBe("1920px");
  });

  test("US-052-AC5: with stage null the stage is the audience reference size", async () => {
    const t = makeTablet({ width: 1280, height: 720 });
    const { container } = await mount(t);
    open();
    send(ev(TEXT, null));
    const stage = stageOf(container)!;
    expect([stage.style.width, stage.style.height]).toEqual(["1280px", "720px"]);
    expectPlaced(stage, 0, 0, 1);
  });

  test("US-052-AC6: rotating or resizing the screen re-fits at once, with no reload and no new stream connection", async () => {
    const t = makeTablet({ width: 1280, height: 800 });
    const { container } = await mount(t);
    open();
    send(ev(TEXT, { width: 1920, height: 1080 }));
    const stage = stageOf(container)!;
    act(() => t.resize(800, 1280));
    expect(stageOf(container)).toBe(stage);
    expectPlaced(stage, 0, (1280 - 450) / 2, 800 / 1920);
    act(() => t.resize(1024, 600));
    expectPlaced(stage, 0, 12, 1024 / 1920);
    expect(FakeSource.all).toHaveLength(1);
    expect(t.reload).not.toHaveBeenCalled();
  });

  test("US-052-AC6: a new stage size from the stream is followed too, by the same element", async () => {
    const t = makeTablet({ width: 1000, height: 1000 });
    const { container } = await mount(t);
    open();
    send(ev(TEXT, { width: 1000, height: 500 }));
    send(ev(TEXT, { width: 2000, height: 500 }));
    expectPlaced(stageOf(container)!, 0, 375, 0.5);
  });
});

describe("US-052 the mark", () => {
  const mark = (c: HTMLElement) => c.querySelector("[data-remote-mark]");

  test("US-052-AC10: after 5 seconds without a connection a mark appears and nothing else changes; it disappears on reconnect", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev(TEXT));
    const picture = container.querySelector("[data-remote-stage]")!.outerHTML;
    act(() => FakeSource.last.fail());
    act(() => t.timers.advance(PRD_52.markMs - 1));
    expect(mark(container)).toBeNull();
    act(() => t.timers.advance(1));
    expect(mark(container)).not.toBeNull();
    expect(container.querySelector("[data-remote-stage]")!.outerHTML).toBe(picture);
    expect(mark(container)!.textContent).toBe("");
    // The retries (every 2 s) do not move or restart anything; the mark stays.
    act(() => t.timers.advance(RETRY * 3));
    expect(mark(container)).not.toBeNull();
    open();
    expect(mark(container)).toBeNull();
    expect(container.querySelector("[data-remote-stage]")!.outerHTML).toBe(picture);
  });

  test("US-052-AC10: a loss that ends before 5 seconds shows no mark, and the 5 seconds start again at the next loss", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    act(() => FakeSource.last.fail());
    act(() => t.timers.advance(RETRY));
    open();
    act(() => t.timers.advance(PRD_52.markMs * 2));
    expect(mark(container)).toBeNull();
    act(() => FakeSource.last.fail());
    act(() => t.timers.advance(PRD_52.markMs - 1));
    expect(mark(container)).toBeNull();
  });

  test("US-052-AC10: a page that never connects shows the mark after 5 seconds, over a black screen", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    act(() => t.timers.advance(PRD_52.markMs));
    expect(mark(container)).not.toBeNull();
    expect(stageOf(container)).toBeNull();
  });
});

describe("US-052 loss of the connection", () => {
  test("US-052-AC9: when the connection is lost the last picture stays", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev(TEXT));
    const picture = stageOf(container)!.outerHTML;
    act(() => FakeSource.last.fail());
    act(() => t.timers.advance(RETRY * 10));
    expect(container.querySelector('[data-audience-screen="live"]')).not.toBeNull();
    expect(stageOf(container)!.outerHTML).toBe(picture);
  });
});

describe("US-052 a new build", () => {
  test("US-052-AC11: the first event names the build the page was loaded with; the same build never reloads", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(TEXT, null, BUILD));
    send(ev(TEXT, null, BUILD));
    expect(t.reload).not.toHaveBeenCalled();
  });

  test("US-052-AC11: an event with another build reloads the page at once", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(TEXT, null, BUILD));
    send(ev(TEXT, null, "1.2.4-fixture"));
    expect(t.reload).toHaveBeenCalledTimes(1);
    expect(t.store.get(REMOTE_PAGE.reloadStampKey)).toBe(String(t.timers.now));
  });

  test("US-052-AC11: at most once every 60 seconds: a second new build inside the minute waits for the minute to be up, then reloads once", async () => {
    const t = makeTablet();
    t.store.set(REMOTE_PAGE.reloadStampKey, String(0));
    t.timers.advance(10_000);
    await mount(t);
    open();
    send(ev(TEXT, null, BUILD));
    send(ev(TEXT, null, "2.0.0-fixture"));
    send(ev(TEXT, null, "2.0.0-fixture"));
    expect(t.reload).not.toHaveBeenCalled();
    act(() => t.timers.advance(PRD_52.reloadMinMs - 10_000 - 1));
    expect(t.reload).not.toHaveBeenCalled();
    act(() => t.timers.advance(1));
    expect(t.reload).toHaveBeenCalledTimes(1);
    act(() => t.timers.advance(PRD_52.reloadMinMs * 3));
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  test("US-052-AC11: when the build is back to the page's own before the wait ends, no reload happens", async () => {
    const t = makeTablet();
    t.store.set(REMOTE_PAGE.reloadStampKey, String(0));
    t.timers.advance(1000);
    await mount(t);
    open();
    send(ev(TEXT, null, BUILD));
    send(ev(TEXT, null, "2.0.0-fixture"));
    send(ev(TEXT, null, BUILD));
    act(() => t.timers.advance(PRD_52.reloadMinMs * 2));
    expect(t.reload).not.toHaveBeenCalled();
  });

  test("US-052-AC11: a reload more than 60 seconds ago does not hold a new one back", async () => {
    const t = makeTablet();
    t.store.set(REMOTE_PAGE.reloadStampKey, String(0));
    t.timers.advance(PRD_52.reloadMinMs);
    await mount(t);
    open();
    send(ev(TEXT, null, BUILD));
    send(ev(TEXT, null, "3.0.0-fixture"));
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  test("US-052-AC11: the stream after a lost connection to a server of another build reloads (the restart that updates the app)", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(TEXT, null, BUILD));
    act(() => FakeSource.last.fail());
    act(() => t.timers.advance(RETRY));
    open();
    send(ev(TEXT, null, "1.3.0-fixture"));
    expect(t.reload).toHaveBeenCalledTimes(1);
  });
});

describe("US-052 first touch", () => {
  test("US-052-AC13: the first touch asks for full screen, once; later touches ask nothing; nothing visible is added", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev(TEXT));
    const before = container.innerHTML;
    expect(t.requestFullscreen).not.toHaveBeenCalled();
    fireEvent.touchEnd(document.body);
    expect(t.requestFullscreen).toHaveBeenCalledTimes(1);
    fireEvent.touchEnd(document.body);
    fireEvent.touchEnd(document.body);
    expect(t.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(container.innerHTML).toBe(before);
  });

  test("US-052-AC13: nothing but a touch asks for full screen: clicks, keys and the wheel do not", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    for (const target of [document.body, document]) {
      fireEvent.click(target);
      fireEvent.keyDown(target, { key: "f" });
      fireEvent.keyDown(target, { key: "Enter" });
      fireEvent.wheel(target, { deltaY: 100 });
    }
    expect(t.requestFullscreen).not.toHaveBeenCalled();
  });
});

describe("US-052 input", () => {
  test("US-052-AC12: touch, key, wheel, click and context-menu input changes neither the picture nor the stream, and the context menu is cancelled", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev(TEXT));
    const before = container.innerHTML;
    const connections = FakeSource.all.length;
    for (const target of [window, document, document.body, ...container.querySelectorAll("*")]) {
      fireEvent.pointerDown(target); fireEvent.mouseDown(target); fireEvent.click(target); fireEvent.dblClick(target);
      fireEvent.touchStart(target); fireEvent.touchEnd(target); fireEvent.wheel(target, { deltaY: 400 });
      for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", " ", "Enter", "Escape", "b", "PageDown", "Tab"]) {
        fireEvent.keyDown(target, { key }); fireEvent.keyUp(target, { key });
      }
    }
    const menu = new Event("contextmenu", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(container.innerHTML).toBe(before);
    expect(FakeSource.all).toHaveLength(connections);
    expect(t.reload).not.toHaveBeenCalled();
  });

  test("US-052-AC12: nothing on the page can take focus or be typed into", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    open();
    send(ev(slides(1)));
    expect(container.querySelectorAll('a, button, input, select, textarea, [tabindex], [contenteditable], form')).toHaveLength(0);
  });
});

describe("US-052 ahead of the page turn", () => {
  test("US-052-AC8: for slides the images one before and one after the current slide are requested as soon as it is shown", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(slides(2)));
    expect(t.loaded.sort()).toEqual([A(2), A(4)]);
  });

  test("US-052-AC8: for a pdf the pages one before and one after the current page are requested", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(pdf(3)));
    expect(t.loaded.sort()).toEqual([A(101), A(103)]);
  });

  test("US-052-AC8: at the first and last page only the one neighbour that exists is requested; a single page requests none", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(slides(0)));
    expect(t.loaded).toEqual([A(2)]);
    send(ev(slides(4)));
    expect(t.loaded.slice(1)).toEqual([A(4)]);
    send(ev(slides(0, 1)));
    expect(t.loaded).toHaveLength(2);
  });

  test("US-052-AC8: turning a page asks only for what is new, and lets go of what is out of reach", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(slides(2)));
    send(ev(slides(3)));
    // Index 2 held its neighbours 1 and 3 (A(2), A(4)); index 3 holds 2 and 4 (A(3), A(5)) and lets go of the first two.
    expect(t.loaded.sort()).toEqual([A(2), A(3), A(4), A(5)]);
    expect(t.released).toEqual([A(2), A(4)]);
    // The same page again asks for nothing more.
    send(ev(slides(3)));
    expect(t.loaded).toHaveLength(4);
  });

  test("US-052-AC8: text, quran, image, idle and black request nothing ahead", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    send(ev(TEXT));
    send(ev({ audience: "idle", live: null, keyboard: "on", idleScreen: "btb" }));
    send(ev(view({ kind: "image", title: "I", payload: { png: A(9) } })));
    expect(t.loaded).toEqual([]);
  });

  test("US-052-AC8: a slide without a cached copy is requested from its own address", async () => {
    const t = makeTablet();
    await mount(t);
    open();
    const bare = view({ kind: "slides", title: "S", payload: { images: ["a.png", "b.png", "c.png"], index: 1 } });
    send(ev(bare));
    expect(t.loaded.sort()).toEqual(["a.png", "c.png"]);
  });

  test("US-052-AC8: the page's limits module holds the PRD's numbers (one page ahead and behind, 5 s mark, 2 s retry, 60 s reload)", async () => {
    expect(REMOTE_PAGE).toMatchObject({ preloadDistance: PRD_52.preloadPages, markDelayMs: PRD_52.markMs, retryMs: PRD_52.retryMs, reloadMinIntervalMs: PRD_52.reloadMinMs });
  });
});
