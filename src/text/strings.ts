/** Text view wording: the one module that owns these labels (CLAUDE.md). */
export const TEXT_STRINGS = {
  note: "Page · no slides found, showing enlarged text",
  smaller: "Smaller text",
  larger: "Larger text",
  smallerMark: "A−",
  largerMark: "A+",
  /** Zoom label; `{zoom}` is the percent. */
  zoom: "{zoom}%",
} as const;

/** Host text size at 100 % zoom, in CSS pixels (design/Main.dc.html: 16 px × zoom). */
export const HOST_TEXT_BASE_PX = 16;
