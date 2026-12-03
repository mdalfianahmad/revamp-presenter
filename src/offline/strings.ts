/** Offline wording: the one module that owns these labels (CLAUDE.md). */
export const OFFLINE_STRINGS = {
  cardTitle: "Offline",
  cardHint: "Save every page and its slide images, so a bad connection does not matter.",
  prepare: "Prepare for offline",
  cancel: "Cancel",
  cancelling: "Stopping after this item…",
  /** `{n}` the item in progress, `{total}` how many items are known so far. */
  progress: "{n} of {total}",
  /** A page item in progress: `{label}` the page's name. */
  pageItem: "{label}",
  /** An image item in progress: `{label}` the page's name, `{n}` the slide number. */
  imageItem: "{label}, slide {n}",
  neverPrepared: "Not prepared yet",
  /** `{date}` a stored date and time; the counts and size come from the cache. */
  lastPrepared: "Last prepared: {date}, {pages}, {images}, {size}",
  pages: { one: "{n} page", other: "{n} pages" },
  images: { one: "{n} image", other: "{n} images" },
  summaryTitle: "Summary",
  summaryCancelled: "Stopped before the end.",
  savedHeading: "Saved ({n})",
  failedHeading: "Failed ({n})",
  notSavedHeading: "Not saved ({n})",
  notSaved: "not saved",
  nothingSaved: "Nothing was saved.",
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  /** `{d}` day, `{month}`, `{y}` year, `{time}` as 24-hour HH:MM. */
  date: "{d} {month} {y}, {time}",
  units: ["B", "KB", "MB", "GB"],
} as const;
