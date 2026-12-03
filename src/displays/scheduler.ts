/**
 * Repeating work behind an interface, so tests drive polling with a fake and no real timers.
 * (CLAUDE.md: time comes from an injectable clock; logic never reads the system time.)
 */
export interface Scheduler {
  /** Run `fn` every `ms` until the returned function is called. */
  every(ms: number, fn: () => void): () => void;
}

export const systemScheduler: Scheduler = {
  every(ms, fn) {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  },
};
