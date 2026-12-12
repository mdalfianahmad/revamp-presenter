/**
 * The numbers of US-052 as the PRD writes them, kept apart from `src/remote/limits.ts` so a test
 * does not agree with a wrong limit just because both read the same constant.
 */
export const PRD_52 = {
  /** AC10: a grey mark after 5 seconds without a connection. */
  markMs: 5000,
  /** AC9: retry every 2 seconds. */
  retryMs: 2000,
  /** AC11: reload at most once every 60 seconds. */
  reloadMinMs: 60_000,
  /** AC8: the page before and the page after. */
  preloadPages: 1,
} as const;
