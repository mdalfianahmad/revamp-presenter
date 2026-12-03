/**
 * The link between the screenshot flow and the Sunnah view, one per host bridge (the host
 * window has one bridge for its whole life). The Sunnah view registers how to hide and show its
 * native surface and asks for a screenshot from its "Send to screen" (US-028-AC7); the
 * screenshot runtime (`ScreenshotRuntime.tsx`, mounted once in the shell) runs the flow.
 */
import type { HostBridge } from "../platform/bridge";

/** A native surface drawn above the page, which the selection overlay must never cover. */
export interface NativeSurface {
  hide(): Promise<void>;
  show(): Promise<void>;
}

export interface ScreenshotHub {
  /** The Sunnah view registers its surface while it is open; returns the unregister function. */
  setSurface(surface: NativeSurface): () => void;
  surface(): NativeSurface | null;
  /** Ask for a screenshot (rail button, or "Send to screen" in the Sunnah view). */
  start(): void;
  /** The runtime listens for `start`; returns the unsubscribe function. */
  onStart(listener: () => void): () => void;
}

function createHub(): ScreenshotHub {
  let current: NativeSurface | null = null;
  const listeners = new Set<() => void>();
  return {
    setSurface(surface) {
      current = surface;
      return () => {
        if (current === surface) current = null;
      };
    },
    surface: () => current,
    start() {
      for (const l of [...listeners]) l();
    },
    onStart(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const hubs = new WeakMap<HostBridge, ScreenshotHub>();

export function screenshotHub(bridge: HostBridge): ScreenshotHub {
  let hub = hubs.get(bridge);
  if (!hub) {
    hub = createHub();
    hubs.set(bridge, hub);
  }
  return hub;
}
