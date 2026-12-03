/** Resource page wording: the one module that owns these labels (CLAUDE.md). */
export const PAGE_STRINGS = {
  loading: "Loading page…",
  retry: "Retry",
  source: "Source:",
  /** Shown when the fresh copy could not be fetched; `{date}` is the stored fetch date and time. */
  savedCopy: "Saved copy from {date}",
  slidesNote: "Slides from the page",
  textNote: "Page · no slides found, showing enlarged text",
} as const;
