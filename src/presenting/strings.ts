/**
 * Presenting wording: the one module that owns these labels (CLAUDE.md: no label literal in a
 * component). Error sentences live in the catalogue, `src/log/errors.ts`.
 */
export const PRESENTING_STRINGS = {
  send: "Send to screen",
  stop: "Stop",
  bar: {
    label: "Live controls",
    liveTitle: "Live",
    previous: "Previous",
    next: "Next",
    scrollUp: "Scroll up",
    scrollDown: "Scroll down",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    black: "Black",
    stop: "Stop",
  },
  keyboard: { on: "Keyboard: on", off: "Keyboard: off" },
  status: {
    ready: "Display ready",
    live: "Live",
    black: "Audience: black",
    none: "No display",
    /** Session 28 (US-054-AC2): no audience window can exist and tablet displays are running. */
    tabletsOnly: "Tablets only",
  },
  previewLabel: "Audience preview",
  /** The live preview panel (session 14) and its collapse/expand control. */
  panel: {
    label: "Live preview",
    collapse: "Hide preview",
    expand: "Show preview",
    /** Session 34: the swap button, by what a press does. */
    liveLarge: "Make live large",
    browseLarge: "Make browsing large",
    /** Session 23: where the live content is; `{n}` the current slide or page, `{total}` the count. */
    counter: "{n} / {total}",
    /** The counter's accessible name, by what the live kind counts. */
    counterLabel: { slide: "Slide {n} of {total}", page: "Page {n} of {total}" },
    /** Session 23: how to drive the live content from the keyboard or the preview. */
    hintPaged: "Use the ← → arrow keys to change slide.",
    hintScroll: "Scroll over this preview, or use the ↑ ↓ arrow keys.",
  },
} as const;
