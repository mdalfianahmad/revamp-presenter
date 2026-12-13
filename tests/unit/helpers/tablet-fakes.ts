/**
 * Fakes for the tablet page's unit tests (US-052): a stream source that tests drive by hand, and
 * timers that only move when a test advances them (the page's timers are injectable).
 */
import type { StreamSource, Timers } from "../../../src/platform/remote";

export class FakeSource implements StreamSource {
  static all: FakeSource[] = [];
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent<string>) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  closed = false;
  constructor(readonly path: string) {
    FakeSource.all.push(this);
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.(new Event("open"));
  }
  send(event: unknown) {
    this.onmessage?.(new MessageEvent("message", { data: typeof event === "string" ? event : JSON.stringify(event) }));
  }
  fail() {
    this.onerror?.(new Event("error"));
  }
  static reset() {
    FakeSource.all = [];
  }
  static get last(): FakeSource {
    return FakeSource.all[FakeSource.all.length - 1];
  }
}

/** Timers that run only when `advance` says so; `now` is the sum of what was advanced. */
export class ManualTimers implements Timers {
  now = 0;
  private next = 1;
  private pending = new Map<number, { at: number; fn: () => void }>();
  set(fn: () => void, ms: number): number {
    const id = this.next++;
    this.pending.set(id, { at: this.now + ms, fn });
    return id;
  }
  clear(handle: unknown) {
    this.pending.delete(handle as number);
  }
  get waiting() {
    return this.pending.size;
  }
  advance(ms: number) {
    const end = this.now + ms;
    for (;;) {
      const due = [...this.pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.pending.delete(due[0]);
      this.now = due[1].at;
      due[1].fn();
    }
    this.now = end;
  }
}
