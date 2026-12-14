/**
 * One update check (US-045): ask for the feed, give up after 10 seconds, judge the answer.
 * The timer is injected, so tests never wait and never read the clock.
 */
import { judgeFeed, type FeedVerdict } from "./feed";

/** US-045-AC4: a check that takes longer than this has failed. */
export const UPDATE_CHECK_TIMEOUT_MS = 10_000;

export type CheckResult = FeedVerdict | { kind: "failed"; cause?: string };

export interface CheckDeps {
  /** The feed's text (the bridge's `updateFeed`). Rejects with `UPDATE-...: ...` on failure. */
  feed: () => Promise<string>;
  running: string;
  /** This platform's updater key (`HostBridge.updateInfo`); see `judgeFeed`. */
  target?: string | null;
  /** Resolves after `ms` milliseconds. */
  wait: (ms: number) => Promise<void>;
}

const CAUSE = /^([A-Z]+(?:-[A-Z0-9]+)+):/;

/** A failed check, with the code prefix of the error (bridge convention `CODE: what happened`). */
function failed(e: unknown): CheckResult {
  const cause = CAUSE.exec(e instanceof Error ? e.message : String(e))?.[1];
  return cause ? { kind: "failed", cause } : { kind: "failed" };
}

export async function checkForUpdate({ feed, running, target, wait }: CheckDeps): Promise<CheckResult> {
  // Same message shape as the native side's own timeout (`src-tauri/src/lifecycle.rs`).
  const timeout = wait(UPDATE_CHECK_TIMEOUT_MS).then(() => failed(new Error("UPDATE-TIMEOUT: no answer within the time limit")));
  const answer = feed().then((text): CheckResult => judgeFeed(text, running, target), failed);
  return Promise.race([answer, timeout]);
}

/** The default timer (a plain timeout; no clock read). */
export const realWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
