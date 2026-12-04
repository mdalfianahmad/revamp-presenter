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
  },
  previewLabel: "Audience preview",
  /** The live preview panel (session 14) and its collapse/expand control. */
  panel: { label: "Live preview", collapse: "Hide preview", expand: "Show preview" },
} as const;
