/** A `TabletEnv` made of fakes, and a bridge on a fake stream, for the tablet page's unit tests (US-052). */
import { vi } from "vitest";
import { createRemoteBridge } from "../../../src/platform/remote";
import type { TabletEnv } from "../../../src/remote/env";
import { FakeSource, ManualTimers } from "./tablet-fakes";

export const RETRY = 2000;

/**
 * `manualDefer`: the page's deferred draws wait in `deferred` until a test runs them (S29: the
 * page draws only the newest of the events that arrived since it last drew). Without it a deferred
 * draw runs at once, as every US-052 test expects.
 */
export function makeTablet(screen = { width: 1280, height: 800 }, { manualDefer = false } = {}) {
  const deferred: (() => void)[] = [];
  FakeSource.reset();
  const timers = new ManualTimers();
  const store = new Map<string, string>();
  const state = { screen };
  const resizeListeners = new Set<() => void>();
  const loaded: string[] = [];
  const released: string[] = [];
  const reload = vi.fn();
  const requestFullscreen = vi.fn();
  const env: TabletEnv = {
    timers,
    now: () => timers.now,
    storage: { get: (k) => store.get(k) ?? null, set: (k, v) => void store.set(k, v) },
    reload,
    screen: () => ({ ...state.screen }),
    onResize: (cb) => {
      resizeListeners.add(cb);
      return () => void resizeListeners.delete(cb);
    },
    requestFullscreen,
    loadImage: (url) => {
      loaded.push(url);
      return { release: () => void released.push(url) };
    },
    defer: (fn) => (manualDefer ? void deferred.push(fn) : fn()),
  };
  const bridge = createRemoteBridge({ streamPath: "/stream", retryMs: RETRY, openStream: (p) => new FakeSource(p), timers });
  return {
    env, bridge, timers, store, reload, requestFullscreen, loaded, released, deferred,
    /** Run the deferred draws queued so far (as the browser does once the arrived events are taken in). */
    runDeferred() {
      for (const fn of deferred.splice(0)) fn();
    },
    resize(width: number, height: number) {
      state.screen = { width, height };
      resizeListeners.forEach((l) => l());
    },
  };
}

export const BUILD = "1.2.3-fixture";
export const A = (n: number) => `/asset/${n.toString(16).padStart(64, "0")}`;
export const ev = (view: unknown, stage: { width: number; height: number } | null = { width: 1920, height: 1080 }, build = BUILD) => ({ view, stage, build });
export const view = (live: unknown, audience = "live") => ({ audience, live, keyboard: "on", idleScreen: "revamp" });
export const slides = (index: number, n = 5) => view({ kind: "slides", title: "S", payload: { images: Array.from({ length: n }, (_, i) => `https://example.invalid/${i}.png`), sources: Array.from({ length: n }, (_, i) => A(i + 1)), index } });
export const pdf = (page: number, n = 5) => view({ kind: "pdf", title: "P", payload: { slot: "remind", pageCount: n, page, pages: Array.from({ length: n }, (_, i) => A(100 + i)) } });
