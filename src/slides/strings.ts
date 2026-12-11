/** Slide viewer wording: the one module that owns these labels (CLAUDE.md). */
export const SLIDE_STRINGS = {
  previous: "Previous slide",
  next: "Next slide",
  /** Thumbnail button label; `{n}` is the 1-based slide number. */
  thumb: "Slide {n}",
  /** Counter; `{n}` the current slide, `{total}` the count. */
  counter: "{n} / {total}",
  strip: "Slides",
  hint: "Arrow keys also work",
  /** Session 24: the name of the section buttons, as a group. */
  sections: "Sections",
} as const;

/** Fill `{name}` placeholders in a message from `values`; unknown names are left as written. */
export function fillMessage(message: string, values: Record<string, string | number>): string {
  return message.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}
