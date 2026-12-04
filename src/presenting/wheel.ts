/**
 * Wheel and trackpad scrolling of live text (session 16; no PRD criterion: Alfian's request of
 * 4 December 2026: "Mouse/trackpad wheel scrolling ... while presenting a text-only page, in
 * addition to the arrow keys. Smooth, no jumps."). Owned by area F, beside the key router.
 *
 * - `wheelViewports`: a wheel delta in audience viewport heights, in proportion (`WHEEL` in
 *   `limits.ts`).
 * - `routeWheel`: whether the wheel drives the live content now. Like the presenting keys
 *   (US-030-AC1, AC4, AC6, AC7): only text scrolls, only while live or black, only with the
 *   presenting keyboard on.
 * - `createWheelDriver`: sums deltas per animation frame and hands the reducer at most
 *   `WHEEL.maxStepViewports` a frame, carrying the rest to the next frames, so the live text glides
 *   and lands exactly where the wheel asked. Input the text cannot follow (at its top or bottom)
 *   is dropped, and a change of direction drops the rest of the other way, so reverse input
 *   always answers on the next frame (review of PR #17). The frame scheduler is injected (tests pass their
 *   own); no clock is read.
 */
import { KIND_CONTROLS } from "./applies";
import { PAGE_STEP_VIEWPORTS, SCROLL_FRACTION, WHEEL } from "./limits";
import type { TextMetrics } from "./metrics";
import { presentingReducer } from "./reducer";
import type { PresentingState } from "./types";
import { isPresentingState } from "./validate";

/** `WheelEvent.deltaMode` values (DOM spec). */
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

/** A wheel delta (vertical) in audience viewport heights; positive scrolls down. */
export function wheelViewports(e: { deltaY: number; deltaMode: number }): number {
  if (!Number.isFinite(e.deltaY)) return 0;
  if (e.deltaMode === DOM_DELTA_PAGE) return e.deltaY * PAGE_STEP_VIEWPORTS;
  const px = e.deltaMode === DOM_DELTA_LINE ? e.deltaY * WHEEL.linePx : e.deltaY;
  return px / WHEEL.pxPerViewport;
}

/** True when the wheel drives the live content: live or black, text, presenting keyboard on. */
export function routeWheel(state: PresentingState): boolean {
  if (state.audience === "idle" || !state.live || state.keyboard === "off") return false;
  return KIND_CONTROLS[state.live.kind].scrolls;
}

/**
 * One frame's wheel step on the host: the next state, and whether the text can still move further
 * the same way (false when the wheel does not drive the content, nothing moved, or the text has
 * reached its top or bottom). The driver drops input that cannot move anything.
 */
export function wheelStep(state: PresentingState, viewports: number, metrics: TextMetrics | null): { next: PresentingState; more: boolean } {
  if (!routeWheel(state)) return { next: state, more: false };
  const next = presentingReducer(state, { type: "wheel", viewports, metrics });
  if (next === state || next.live?.kind !== "text") return { next, more: false };
  const at = next.live.payload.scroll;
  return { next, more: viewports > 0 ? at < SCROLL_FRACTION.max : at > SCROLL_FRACTION.min };
}

/**
 * The audience window passes a wheel on to the host only while text is live or black (PRD
 * US-001-AC3, its exception). It decides nothing else: the host routes the intent as its own wheel.
 */
export function audienceForwardsWheel(view: unknown): boolean {
  if (!isPresentingState(view)) return false;
  return view.audience !== "idle" && view.live?.kind === "text";
}

/** A well-formed wheel intent: a finite vertical delta and a DOM delta mode (0, 1 or 2). */
export function isWheelIntent(v: unknown): v is { deltaY: number; deltaMode: number } {
  if (typeof v !== "object" || v === null) return false;
  const { deltaY, deltaMode } = v as { deltaY?: unknown; deltaMode?: unknown };
  return typeof deltaY === "number" && Number.isFinite(deltaY) && (deltaMode === 0 || deltaMode === DOM_DELTA_LINE || deltaMode === DOM_DELTA_PAGE);
}

export interface WheelDriver {
  /** Add a wheel delta in viewports; it is applied from the next frame on. */
  push(viewports: number): void;
  /** Drop whatever has not been applied yet. */
  cancel(): void;
}

/** Below this, what is left of a wheel delta is rounding, not movement. */
const EPSILON = 1e-9;

/**
 * Sum deltas per frame; each frame calls `step` once with at most `WHEEL.maxStepViewports` (either
 * sign) and keeps the rest for the following frames. `step` answers whether the text can still move
 * that way; `onBusy` hears when input starts and stops waiting.
 */
export function createWheelDriver(
  schedule: (frame: () => void) => unknown,
  step: (viewports: number) => boolean,
  onBusy: (busy: boolean) => void = () => undefined,
): WheelDriver {
  let pending = 0;
  let scheduled = false;
  let generation = 0;
  let busy = false;
  const report = () => {
    const now = scheduled || pending !== 0;
    if (now !== busy) {
      busy = now;
      onBusy(now);
    }
  };
  const run = (gen: number) => {
    if (gen !== generation) return;
    scheduled = false;
    const s = Math.max(-WHEEL.maxStepViewports, Math.min(WHEEL.maxStepViewports, pending));
    pending -= s;
    if (Math.abs(pending) < EPSILON) pending = 0;
    // Input the text cannot follow (it is at its end, or nothing moved) is dropped, never kept:
    // kept, it would swallow the next input the other way.
    if (s !== 0 && !step(s) && Math.sign(pending) === Math.sign(s)) pending = 0;
    if (pending !== 0) arm();
    report();
  };
  const arm = () => {
    if (scheduled) return;
    scheduled = true;
    const gen = generation;
    schedule(() => run(gen));
  };
  return {
    push(viewports) {
      if (!Number.isFinite(viewports) || viewports === 0) return;
      // A change of direction drops what is left of the other way: the text turns on the next frame.
      pending = Math.sign(pending) === -Math.sign(viewports) ? viewports : pending + viewports;
      arm();
      report();
    },
    cancel() {
      pending = 0;
      scheduled = false;
      generation++;
      report();
    },
  };
}
