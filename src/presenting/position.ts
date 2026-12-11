/**
 * Where the live content is and how to drive it, for the live preview panel (session 23, Alfian's
 * request of 10 December 2026: a slide counter in the live preview, and a hint about the arrow
 * keys and scrolling). Pure: read from presenting state, never stored in it, never published.
 */
import { KIND_CONTROLS } from "./applies";
import { PRESENTING_STRINGS } from "./strings";
import type { LiveContent, PresentingState } from "./types";

const S = PRESENTING_STRINGS.panel;

/** A 1-based position in paged live content. */
export interface LivePosition {
  n: number;
  total: number;
  /** What is counted: decides the accessible name. */
  unit: keyof typeof S.counterLabel;
}

/**
 * The current slide or page and how many there are; null for content with no pages (text, a
 * screenshot), for nothing live, and for an empty list. A bundled PDF section counts within the
 * section it was sent with, as the audience does.
 */
export function livePosition(live: LiveContent | null): LivePosition | null {
  if (!live) return null;
  const at = ((): LivePosition | null => {
    switch (live.kind) {
      case "slides":
        return { n: live.payload.index + 1, total: live.payload.images.length, unit: "slide" };
      case "pdf":
        return { n: live.payload.page, total: live.payload.pageCount, unit: "slide" };
      case "quran":
        return { n: live.payload.page + 1, total: live.payload.pageCount, unit: "page" };
      default:
        return null;
    }
  })();
  return at && at.total > 0 ? at : null;
}

/**
 * The hint for the live content, or null when neither the keys nor the wheel drive it: nothing
 * live, the presenting keyboard off (the same conditions as `routeKey` and `routeWheel`), or a
 * kind that neither pages nor scrolls.
 */
export function liveHint(state: PresentingState): string | null {
  if (state.audience === "idle" || !state.live || state.keyboard === "off") return null;
  const applies = KIND_CONTROLS[state.live.kind];
  if (applies.paged) return S.hintPaged;
  if (applies.scrolls) return S.hintScroll;
  return null;
}
