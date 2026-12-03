// STUB (US-003 test-first rewrite): same exports, no behaviour.
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date(0) };
