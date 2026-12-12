/**
 * A tablet that was left open follows the app's updates: when an event names another build than
 * the page was loaded with, the page reloads itself, at most once every `minIntervalMs`
 * (US-052-AC11). The time of the last reload is kept in session storage so it holds across the
 * reload itself; a reload that is not yet allowed is set for the moment it is.
 */
import type { Timers } from "../platform/remote";

export interface BuildGuardOptions {
  timers: Timers;
  now(): number;
  storage: { get(key: string): string | null; set(key: string, value: string): void };
  reload(): void;
  stampKey: string;
  minIntervalMs: number;
}

export interface BuildGuard {
  /** Tell the guard the build an event named. The first one is the build this page was loaded with. */
  seen(build: string): void;
  dispose(): void;
}

export function createBuildGuard(o: BuildGuardOptions): BuildGuard {
  let loaded: string | null = null;
  let latest: string | null = null;
  let waiting: unknown;

  const attempt = () => {
    waiting = undefined;
    if (loaded === null || latest === null || latest === loaded) return;
    const stamp = Number(o.storage.get(o.stampKey));
    const since = o.now() - stamp;
    if (o.storage.get(o.stampKey) !== null && Number.isFinite(stamp) && since >= 0 && since < o.minIntervalMs) {
      if (waiting === undefined) waiting = o.timers.set(attempt, o.minIntervalMs - since);
      return;
    }
    o.storage.set(o.stampKey, String(o.now()));
    o.reload();
  };

  return {
    seen(build) {
      if (loaded === null) {
        loaded = build;
        latest = build;
        return;
      }
      latest = build;
      if (waiting === undefined) attempt();
    },
    dispose() {
      if (waiting !== undefined) o.timers.clear(waiting);
      waiting = undefined;
    },
  };
}
