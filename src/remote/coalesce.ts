/**
 * S29-freeze (owner report, 13 December 2026): after a stall, a tablet received the states it had
 * missed together and drew each in turn, "catching up" with the audience screen. The page keeps
 * only the newest state that arrived since it last drew, and draws it once the arrived events are
 * taken in (`defer`). An older state is never drawn after a newer one: the stream delivers states
 * in publish order (US-051-AC2), and a newer one replaces the one waiting.
 */
export interface Latest<T> {
  /** A state arrived: it replaces any state still waiting to be drawn. */
  push(value: T): void;
  /** Stop: nothing waiting is drawn. */
  stop(): void;
}

export function createLatest<T>(defer: (fn: () => void) => void, draw: (value: T) => void): Latest<T> {
  let waiting: { value: T } | null = null;
  let queued = false;
  let stopped = false;
  const flush = () => {
    queued = false;
    const next = waiting;
    waiting = null;
    if (!stopped && next) draw(next.value);
  };
  return {
    push(value) {
      if (stopped) return;
      waiting = { value };
      if (!queued) {
        queued = true;
        defer(flush);
      }
    },
    stop() {
      stopped = true;
      waiting = null;
    },
  };
}
