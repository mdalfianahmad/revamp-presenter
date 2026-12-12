/**
 * The grey mark's timing (US-052-AC10): it shows once the stream has been missing for
 * `delayMs`, counted from the loss (or from the start of a page that never connected), and goes
 * the moment the stream is back. Retries do not restart the count. A small store the page reads
 * with `useSyncExternalStore`; the timer is the page's injected one.
 */
import type { Timers } from "../platform/remote";

export interface Mark {
  /** True while the mark is shown. */
  shown(): boolean;
  subscribe(listener: () => void): () => void;
  /** Tell it whether the stream is open now. */
  connection(connected: boolean): void;
  dispose(): void;
}

export function createMark(timers: Timers, delayMs: number): Mark {
  const listeners = new Set<() => void>();
  let shown = false;
  let timer: unknown;
  const set = (next: boolean) => {
    if (shown === next) return;
    shown = next;
    for (const l of [...listeners]) l();
  };
  const start = () => {
    if (timer !== undefined) return;
    timer = timers.set(() => {
      timer = undefined;
      set(true);
    }, delayMs);
  };
  // Not connected yet: the count starts with the page.
  start();
  return {
    shown: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    connection(connected) {
      if (connected) {
        if (timer !== undefined) timers.clear(timer);
        timer = undefined;
        set(false);
      } else start();
    },
    dispose() {
      if (timer !== undefined) timers.clear(timer);
      timer = undefined;
      listeners.clear();
    },
  };
}
