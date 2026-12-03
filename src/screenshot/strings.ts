/** Screenshot wording: the one module that owns these labels. Error sentences live in `src/log/errors.ts`. */
export const SCREENSHOT_STRINGS = {
  hint: "Drag to select · Esc to cancel",
  overlayLabel: "Screenshot selection",
  present: "Present",
  copy: "Copy",
  cancel: "Cancel",
  dismiss: "Close",
  /** The title of the image sent to the screen (the control bar shows it). */
  title: "Screenshot",
} as const;

/** The key that discards the screenshot (US-039-AC4). */
export const CANCEL_KEY = "Escape";
