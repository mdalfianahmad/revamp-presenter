/**
 * Presenting state: one pure reducer (CLAUDE.md), the single source of truth for what the
 * room sees (PRD "Presenting state"). No React, no bridge, no clock.
 *
 * Send copies the content: the live payload is a snapshot, so later changes in a host view
 * cannot reach the audience. Anything that is not one of the five content kinds is refused.
 */
import { PAGE_STEP_VIEWPORTS, QURAN_SCALE, SCROLL_FRACTION, SCROLL_STEP_VIEWPORTS, TEXT_ZOOM, WHEEL } from "./limits";
import type { TextMetrics } from "./metrics";
import type { LiveContent, PresentingState } from "./types";
import { isLiveContent, isPresentingState } from "./validate";

/** The scroll steps in viewport heights an action may use. */
export const SCROLL_STEPS = [SCROLL_STEP_VIEWPORTS, -SCROLL_STEP_VIEWPORTS, PAGE_STEP_VIEWPORTS, -PAGE_STEP_VIEWPORTS] as const;

export const INITIAL_PRESENTING: PresentingState = Object.freeze({ audience: "idle", live: null, keyboard: "on" }) as PresentingState;

export type PresentingAction =
  /**
   * `screenAvailable`: there is somewhere to present: an audience window can exist (US-028-AC8), or
   * none can and tablet displays are running (US-054-AC1). Worked out by the caller, never here.
   */
  | { type: "send"; content: unknown; screenAvailable: boolean }
  /** Adopt a state read back from the bridge when the host page loads. */
  | { type: "restore"; state: unknown }
  /** Previous (-1) or next (+1) slide, PDF page or Quran page. */
  | { type: "page"; delta: 1 | -1 }
  /** Scroll live text by a share of the audience viewport height (negative is up). */
  | { type: "scroll"; viewports: number; metrics: TextMetrics | null }
  /**
   * Scroll live text by a wheel or trackpad step, in audience viewport heights (session 16, Alfian's
   * request of 4 December 2026). Any size, in proportion, at most `WHEEL.maxStepViewports` at once.
   */
  | { type: "wheel"; viewports: number; metrics: TextMetrics | null }
  /** Zoom live text or Quran out (-1) or in (+1) by one step. */
  | { type: "zoom"; delta: 1 | -1 }
  /** Black on or off (live and black only). */
  | { type: "black" }
  /** End presenting: idle, no live content. */
  | { type: "stop" }
  /** Presenting keyboard on or off (live and black only). */
  | { type: "toggleKeyboard" };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The live content after a page step, or the same object when it does not apply. */
function paged(live: LiveContent, delta: number): LiveContent {
  switch (live.kind) {
    case "slides": {
      const index = clamp(live.payload.index + delta, 0, live.payload.images.length - 1);
      return index === live.payload.index ? live : { ...live, payload: { ...live.payload, index } };
    }
    case "pdf": {
      const page = clamp(live.payload.page + delta, 1, live.payload.pageCount);
      return page === live.payload.page ? live : { ...live, payload: { ...live.payload, page } };
    }
    case "quran": {
      const page = clamp(live.payload.page + delta, 0, live.payload.pageCount - 1);
      return page === live.payload.page ? live : { ...live, payload: { ...live.payload, page } };
    }
    default:
      return live;
  }
}

function scrolled(live: LiveContent, viewports: number, metrics: TextMetrics | null): LiveContent {
  if (live.kind !== "text" || !metrics) return live;
  const range = metrics.content - metrics.viewport;
  if (!(range > 0) || !(metrics.viewport > 0)) return live;
  const scroll = clamp(live.payload.scroll + (viewports * metrics.viewport) / range, SCROLL_FRACTION.min, SCROLL_FRACTION.max);
  return scroll === live.payload.scroll ? live : { ...live, payload: { ...live.payload, scroll } };
}

function zoomed(live: LiveContent, delta: number): LiveContent {
  if (live.kind === "text") {
    const zoom = clamp(live.payload.zoom + delta * TEXT_ZOOM.step, TEXT_ZOOM.min, TEXT_ZOOM.max);
    return zoom === live.payload.zoom ? live : { ...live, payload: { ...live.payload, zoom } };
  }
  if (live.kind === "quran") {
    const scale = clamp(live.payload.scale + delta * QURAN_SCALE.step, QURAN_SCALE.min, QURAN_SCALE.max);
    return scale === live.payload.scale ? live : { ...live, payload: { ...live.payload, scale } };
  }
  return live;
}

/** Apply a change to the live content while live or black; anything else is unchanged. */
function onLive(state: PresentingState, change: (live: LiveContent) => LiveContent): PresentingState {
  if (state.audience === "idle" || !state.live) return state;
  const live = change(state.live);
  return live === state.live ? state : { ...state, live };
}

export function presentingReducer(state: PresentingState, action: PresentingAction): PresentingState {
  switch (action.type) {
    case "send":
      if (!action.screenAvailable || !isLiveContent(action.content)) return state;
      return { audience: "live", live: structuredClone(action.content), keyboard: "on" };
    case "restore":
      if (!isPresentingState(action.state)) return state;
      return { audience: action.state.audience, live: action.state.live ? structuredClone(action.state.live) : null, keyboard: action.state.keyboard };
    case "page":
      return onLive(state, (live) => paged(live, action.delta));
    case "scroll":
      if (!(SCROLL_STEPS as readonly number[]).includes(action.viewports)) return state;
      return onLive(state, (live) => scrolled(live, action.viewports, action.metrics));
    case "wheel": {
      if (!Number.isFinite(action.viewports) || action.viewports === 0) return state;
      const viewports = clamp(action.viewports, -WHEEL.maxStepViewports, WHEEL.maxStepViewports);
      return onLive(state, (live) => scrolled(live, viewports, action.metrics));
    }
    case "zoom":
      return onLive(state, (live) => zoomed(live, action.delta));
    case "black":
      if (state.audience === "live") return { ...state, audience: "black" };
      if (state.audience === "black") return { ...state, audience: "live" };
      return state;
    case "stop":
      if (state.audience === "idle") return state;
      return { ...state, audience: "idle", live: null };
    case "toggleKeyboard":
      if (state.audience === "idle") return state;
      return { ...state, keyboard: state.keyboard === "on" ? "off" : "on" };
    default:
      return state;
  }
}
