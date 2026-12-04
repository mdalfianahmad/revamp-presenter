// @vitest-environment jsdom
// Session 18 (recovery of the S16 wheel test flake). No PRD criterion: Alfian's request of
// 4 December 2026 ("Mouse/trackpad wheel scrolling ... Smooth, no jumps.").
//
// Root cause of the WebKit flake in `tests/browser/s16-wheel-scroll.spec.ts`: the wheel driver
// applied one bounded step per animation frame, but each step reached the audience only when
// React later rendered and ran the publishing effect. When the next frame came before that
// render (a busy page), React batched two frame steps into one render, so the audience was given
// one state two steps ahead: a jump. Each frame step must be published in its own frame.
//
// The frame source is injected (a manual `requestAnimationFrame` queue) and React runs as in the
// browser (not inside `act`), so the frames here come back to back, before React's own task.
import { act } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { WHEEL } from "../../src/presenting/limits";
import { setTextMeasure } from "../../src/presenting/metrics";
import type { AudienceView } from "../../src/presenting/types";
import { liveState, view } from "./helpers/presenting";
import { publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";

const N = "No PRD criterion: Alfian's request, 4 December 2026 — wheel scroll";
/** A text column five viewports tall: the scroll range is four viewports. */
const metrics = { viewport: 720, content: 3600 };
const RANGE_VIEWPORTS = (metrics.content - metrics.viewport) / metrics.viewport;
/** One frame's step as a share of the scroll range. */
const FRAME_STEP = WHEEL.maxStepViewports / RANGE_VIEWPORTS;
const scrollOf = (s: unknown) => ((s as AudienceView).live!.payload as { scroll: number }).scroll;

type Global = typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

afterEach(() => {
  (globalThis as Global).IS_REACT_ACT_ENVIRONMENT = true;
  vi.unstubAllGlobals();
  resetFixtures();
  setTextMeasure(null);
});

/** A frame source the test drives: `frame()` runs the callbacks queued before it. */
function manualFrames() {
  let queue: FrameRequestCallback[] = [];
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    queue.push(cb);
    return ++id;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  return {
    frame() {
      const run = queue;
      queue = [];
      for (const cb of run) cb(0);
    },
  };
}

describe("S18 wheel: every frame step reaches the audience in its own frame", () => {
  test(`${N}: frames that come back to back publish one bounded step each, never two at once (no jump)`, async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("text")) });
    setTextMeasure(() => metrics);
    const frames = manualFrames();
    // From here React schedules its work as in the browser, not inside `act`.
    (globalThis as Global).IS_REACT_ACT_ENVIRONMENT = false;
    const before = publishes(shell.mem);
    const given: number[] = [];
    shell.mem.audience.onPresenting((s) => given.push(scrollOf(s)));
    // Four frames' worth of wheel at once, from the audience window.
    await shell.mem.audience.sendWheel({ deltaY: 4 * WHEEL.maxStepViewports * WHEEL.pxPerViewport, deltaMode: 0 });

    // Two frames back to back, with no task for React in between.
    frames.frame();
    const afterFirst = scrollOf(shell.mem.snapshot());
    frames.frame();
    const afterSecond = scrollOf(shell.mem.snapshot());
    // Then let React run whatever it still has queued.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    // Each frame's step is what the audience holds at the end of that frame.
    expect(afterFirst).toBeCloseTo(FRAME_STEP, 12);
    expect(afterSecond).toBeCloseTo(2 * FRAME_STEP, 12);
    // And the audience was given each step on its own: one publish per frame step.
    expect(publishes(shell.mem) - before).toBe(2);
    expect(given.length).toBeGreaterThan(0);
    let last = 0;
    for (const at of given) {
      expect(at - last).toBeLessThanOrEqual(FRAME_STEP + 1e-12);
      last = at;
    }
    expect(last).toBeCloseTo(2 * FRAME_STEP, 12);
  });
});
