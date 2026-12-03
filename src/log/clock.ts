/**
 * Injectable clock (CLAUDE.md: no `Date.now()` in logic). Production code passes
 * `systemClock`; tests pass a fixed one.
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
