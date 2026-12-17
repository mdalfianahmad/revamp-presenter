/**
 * Every number and path the tablet page uses, defined once (CLAUDE.md: no limit as a literal in a
 * component; PRD "Shared contracts", Tablet displays). `retryMs` is the same 2 seconds as the
 * server's `TABLET_RETRY` (`src-tauri/core/src/remote/limits.rs`); a test keeps the two equal.
 */
export const REMOTE_PAGE = {
  /** The live stream the page reads (the server's `/stream` route). */
  streamPath: "/stream",
  /** How long after losing the stream the page tries again, without limit (US-052-AC9). */
  retryMs: 2000,
  /**
   * How long after a slide image fails the page asks for it again, while its placeholder shows
   * (S32-retry, owner report 17 December 2026). The same 2 seconds as `retryMs`.
   */
  slideRetryMs: 2000,
  /** Without a connection for this long, the grey mark appears (US-052-AC10). */
  markDelayMs: 5000,
  /** The page reloads itself for a new build at most this often (US-052-AC11). */
  reloadMinIntervalMs: 60_000,
  /** Slides and PDF pages this far before and after the current one are fetched ahead (US-052-AC8). */
  preloadDistance: 1,
  /** Where the page notes when it last reloaded for a new build (session storage), across the reload (US-052-AC11). */
  reloadStampKey: "revamp-tablet-reloaded-at",
} as const;
