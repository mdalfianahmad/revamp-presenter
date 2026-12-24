/**
 * What the tablet page takes from the browser, behind one interface so tests replace each piece:
 * timers, a clock for the reload rule, session storage, reload, the screen size, full screen and
 * image fetching. `browserEnv` is the only place that touches `window` and `document` for them.
 * (Time comes from the injectable clock of `src/log/clock.ts`, never `Date.now()`.)
 */
import { systemClock } from "../log/clock";
import { browserTimers, type Timers } from "../platform/remote";
import type { Size } from "./fit";

export interface TabletEnv {
  timers: Timers;
  /** Milliseconds, comparable across a reload (a wall clock). */
  now(): number;
  storage: { get(key: string): string | null; set(key: string, value: string): void };
  reload(): void;
  /** The screen's size in CSS pixels now. */
  screen(): Size;
  /** Called when the screen changes size or turns; returns the way to stop. */
  onResize(listener: () => void): () => void;
  /** Ask the browser for full screen. Only ever called from a touch. */
  requestFullscreen(): void;
  /** Start fetching an image so a later page turn does not wait for it. */
  loadImage(url: string): { release(): void };
  /**
   * Run `fn` once the stream events that have arrived are taken in (a task after them), so the page
   * draws only the newest of them (S29-freeze, `coalesce.ts`).
   */
  defer(fn: () => void): void;
}

type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => void };

export function browserEnv(): TabletEnv {
  return {
    timers: browserTimers,
    now: () => systemClock.now().getTime(),
    storage: {
      get: (key) => {
        try {
          return window.sessionStorage.getItem(key);
        } catch {
          return null;
        }
      },
      set: (key, value) => {
        try {
          window.sessionStorage.setItem(key, value);
        } catch {
          // Storage refused: the reload rule then only holds within this page's life.
        }
      },
    },
    reload: () => window.location.reload(),
    screen: () => ({ width: window.innerWidth, height: window.innerHeight }),
    onResize: (listener) => {
      window.addEventListener("resize", listener);
      window.addEventListener("orientationchange", listener);
      return () => {
        window.removeEventListener("resize", listener);
        window.removeEventListener("orientationchange", listener);
      };
    },
    requestFullscreen: () => {
      const root = document.documentElement as FullscreenElement;
      try {
        // A browser answers a refusal with a rejected promise; it is not an error of the page.
        const result = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen?.();
        if (result && typeof (result as Promise<void>).catch === "function") (result as Promise<void>).catch(() => {});
      } catch {
        // No full screen here: the picture is already fitted to the screen.
      }
    },
    loadImage: (url) => {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      // Let go of: a download not finished is stopped, so pages flipped past do not hold up the page
      // now shown (S33-lag).
      return { release: () => img.removeAttribute("src") };
    },
    defer: (fn) => void browserTimers.set(fn, 0),
  };
}
