// Session 16. No PRD criterion: Alfian's request, 4 December 2026 ("Mouse/trackpad wheel scrolling
// on the audience screen while presenting a text-only page, in addition to the arrow keys. Smooth,
// no jumps."). The wheel ends in the one presenting reducer and drives the same live scroll
// fraction as the keys (US-030-AC1); its scale and per-frame step are owned by
// `src/presenting/limits.ts` (WHEEL).
import { describe, expect, test } from "vitest";
import { INITIAL_PRESENTING, presentingReducer, type PresentingAction } from "../../src/presenting/reducer";
import { PAGE_STEP_VIEWPORTS, SCROLL_STEP_VIEWPORTS, WHEEL } from "../../src/presenting/limits";
import { createWheelDriver, routeWheel, wheelStep, wheelViewports } from "../../src/presenting/wheel";
import type { PresentingState } from "../../src/presenting/types";
import { liveState, type FixtureKind } from "./helpers/presenting";

const N = "No PRD criterion: Alfian's request, 4 December 2026 — wheel scroll";
/** A text column five viewports tall: the scroll range is four viewports. */
const metrics = { viewport: 720, content: 3600 };
const RANGE = metrics.content - metrics.viewport;

const run = (state: PresentingState, ...actions: PresentingAction[]) => actions.reduce(presentingReducer, state);
const wheel = (viewports: number, m: typeof metrics | null = metrics): PresentingAction => ({ type: "wheel", viewports, metrics: m });
const scrollOf = (s: PresentingState) => (s.live!.payload as { scroll: number }).scroll;
function textAt(scroll: number, audience: "live" | "black" = "live"): PresentingState {
  const s = liveState("text", audience);
  (s.live!.payload as { scroll: number }).scroll = scroll;
  return s;
}

describe("S16 wheel: reducer", () => {
  test(`${N}: a wheel step moves live text in proportion to its size, in audience viewport heights`, () => {
    const small = run(textAt(0), wheel(0.02));
    expect(scrollOf(small)).toBeCloseTo((0.02 * metrics.viewport) / RANGE, 12);
    const double = run(textAt(0), wheel(0.04));
    expect(scrollOf(double)).toBeCloseTo(2 * scrollOf(small), 12);
    expect(scrollOf(run(small, wheel(0.02)))).toBeCloseTo(scrollOf(double), 12);
    expect(scrollOf(run(double, wheel(-0.02)))).toBeCloseTo(scrollOf(small), 12);
  });

  test(`${N}: one wheel step never moves more than the per-frame limit (no jump)`, () => {
    const big = run(textAt(0), wheel(5));
    expect(scrollOf(big)).toBeCloseTo((WHEEL.maxStepViewports * metrics.viewport) / RANGE, 12);
    const up = run(textAt(0.5), wheel(-5));
    expect(scrollOf(up)).toBeCloseTo(0.5 - (WHEEL.maxStepViewports * metrics.viewport) / RANGE, 12);
  });

  test(`${N}: clamped at the top (0) and the bottom (1)`, () => {
    const top = textAt(0);
    expect(run(top, wheel(-0.05))).toBe(top);
    expect(scrollOf(run(textAt(0.001), wheel(-0.1)))).toBe(0);
    expect(scrollOf(run(textAt(0.999), wheel(0.1)))).toBe(1);
    const bottom = textAt(1);
    expect(run(bottom, wheel(0.1))).toBe(bottom);
  });

  test(`${N}: no effect while idle`, () => {
    expect(run(INITIAL_PRESENTING, wheel(0.1))).toBe(INITIAL_PRESENTING);
  });

  test(`${N}: no effect on paged kinds and images (only text scrolls)`, () => {
    for (const kind of ["slides", "pdf", "quran", "image"] as FixtureKind[]) {
      const s = liveState(kind);
      expect(run(s, wheel(0.1), wheel(-0.1))).toBe(s);
    }
  });

  test(`${N}: still moves the live text while black, and black is kept`, () => {
    const after = run(textAt(0, "black"), wheel(0.1));
    expect(after.audience).toBe("black");
    expect(scrollOf(after)).toBeGreaterThan(0);
  });

  test(`${N}: nothing happens for a zero, non-finite or unmeasured step, or text that fits`, () => {
    const s = textAt(0.5);
    for (const v of [0, Number.NaN, Number.POSITIVE_INFINITY]) expect(run(s, wheel(v))).toBe(s);
    expect(run(s, wheel(0.1, null))).toBe(s);
    expect(run(s, wheel(0.1, { viewport: 720, content: 600 }))).toBe(s);
  });
});

describe("S16 wheel: input", () => {
  test(`${N}: wheel deltas map proportionally; one 100 px mouse notch is one Down step, one page is one Page Down`, () => {
    expect(wheelViewports({ deltaY: 100, deltaMode: 0 })).toBeCloseTo(SCROLL_STEP_VIEWPORTS, 12);
    expect(wheelViewports({ deltaY: -100, deltaMode: 0 })).toBeCloseTo(-SCROLL_STEP_VIEWPORTS, 12);
    expect(wheelViewports({ deltaY: 4, deltaMode: 0 })).toBeCloseTo(4 / WHEEL.pxPerViewport, 12);
    expect(wheelViewports({ deltaY: 3, deltaMode: 1 })).toBeCloseTo((3 * WHEEL.linePx) / WHEEL.pxPerViewport, 12);
    expect(wheelViewports({ deltaY: 1, deltaMode: 2 })).toBeCloseTo(PAGE_STEP_VIEWPORTS, 12);
    expect(wheelViewports({ deltaY: Number.NaN, deltaMode: 0 })).toBe(0);
  });

  test(`${N}: the wheel drives live text only while live or black with the presenting keyboard on`, () => {
    expect(routeWheel(liveState("text"))).toBe(true);
    expect(routeWheel(liveState("text", "black"))).toBe(true);
    expect(routeWheel({ ...liveState("text"), keyboard: "off" })).toBe(false);
    expect(routeWheel(INITIAL_PRESENTING)).toBe(false);
    for (const kind of ["slides", "pdf", "quran", "image"] as FixtureKind[]) expect(routeWheel(liveState(kind))).toBe(false);
  });

  test(`${N}: deltas within one frame are coalesced into one step, and a large delta is spread over frames and lands exactly`, () => {
    const frames: (() => void)[] = [];
    const steps: number[] = [];
    const driver = createWheelDriver((cb) => void frames.push(cb), (v) => (steps.push(v), true));
    for (let i = 0; i < 5; i++) driver.push(0.01);
    expect(frames).toHaveLength(1);
    frames.shift()!();
    expect(steps).toHaveLength(1);
    expect(steps[0]).toBeCloseTo(0.05, 12);
    expect(frames).toHaveLength(0);

    steps.length = 0;
    driver.push(SCROLL_STEP_VIEWPORTS);
    while (frames.length) frames.shift()!();
    expect(steps.length).toBeGreaterThan(1);
    expect(steps.every((v) => v > 0 && v <= WHEEL.maxStepViewports)).toBe(true);
    expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(SCROLL_STEP_VIEWPORTS, 12);
  });

  test(`${N}: a cancelled driver drops what is pending`, () => {
    const frames: (() => void)[] = [];
    const steps: number[] = [];
    const driver = createWheelDriver((cb) => void frames.push(cb), (v) => (steps.push(v), true));
    driver.push(1);
    driver.cancel();
    while (frames.length) frames.shift()!();
    expect(steps).toEqual([]);
  });

  // Review of PR #17 (BLOCKING 1): input past the end must not be kept, or reverse input is swallowed.
  /** The host's wheel path on a plain state variable: the driver, `wheelStep` and the reducer. */
  function hostWheel(start: PresentingState, m: typeof metrics) {
    const frames: (() => void)[] = [];
    const busy: boolean[] = [];
    let state = start;
    const driver = createWheelDriver(
      (cb) => void frames.push(cb),
      (v) => {
        const r = wheelStep(state, v, m);
        state = r.next;
        return r.more;
      },
      (b) => busy.push(b),
    );
    return {
      driver,
      busy,
      frame: () => frames.shift()?.(),
      drain: () => {
        while (frames.length) frames.shift()!();
      },
      scroll: () => scrollOf(state),
    };
  }
  /** Text four viewports tall: the scroll range is three viewports. */
  const FOUR = { viewport: 720, content: 4 * 720 };

  test(`${N}: 20 notches down past the end, then 1 notch up, moves the text up by one notch`, () => {
    const h = hostWheel(textAt(0), FOUR);
    for (let i = 0; i < 20; i++) h.driver.push(wheelViewports({ deltaY: 100, deltaMode: 0 }));
    // The notch up comes as soon as the text has reached its end.
    for (let i = 0; i < 60 && h.scroll() < 1; i++) h.frame();
    expect(h.scroll()).toBe(1);
    h.driver.push(wheelViewports({ deltaY: -100, deltaMode: 0 }));
    h.drain();
    expect(h.scroll()).toBeCloseTo(1 - SCROLL_STEP_VIEWPORTS / 3, 12);
  });

  test(`${N}: a fling past the end, then reverse input, moves up on the very next frame`, () => {
    const h = hostWheel(textAt(0), FOUR);
    h.driver.push(50);
    for (let i = 0; i < 40 && h.scroll() < 1; i++) h.frame();
    expect(h.scroll()).toBe(1);
    h.driver.push(-0.05);
    h.frame();
    expect(h.scroll()).toBeCloseTo(1 - 0.05 / 3, 12);
  });

  test(`${N}: reversing during a fling drops the rest of the fling and moves the other way on the next frame`, () => {
    const h = hostWheel(textAt(0), FOUR);
    h.driver.push(2);
    h.frame();
    h.frame();
    const mid = h.scroll();
    expect(mid).toBeCloseTo(0.2 / 3, 12);
    h.driver.push(-0.05);
    h.frame();
    expect(h.scroll()).toBeCloseTo(mid - 0.05 / 3, 12);
    h.drain();
    expect(h.scroll()).toBeCloseTo(mid - 0.05 / 3, 12);
  });

  test(`${N}: the driver reports busy while input is waiting and idle once it is applied or dropped at the end`, () => {
    const h = hostWheel(textAt(0.99), FOUR);
    h.driver.push(5);
    expect(h.busy).toEqual([true]);
    h.drain();
    expect(h.scroll()).toBe(1);
    expect(h.busy).toEqual([true, false]);
  });

  test(`${N}: wheelStep does nothing and asks for no more when the wheel does not drive the content`, () => {
    for (const s of [INITIAL_PRESENTING, liveState("slides"), { ...liveState("text"), keyboard: "off" as const }]) {
      expect(wheelStep(s, 0.1, metrics)).toEqual({ next: s, more: false });
    }
  });
});
