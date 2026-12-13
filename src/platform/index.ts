/**
 * Picks the bridge implementation once per page.
 * Inside Tauri: the Tauri bridge. Anywhere else (headless browser tests of the production
 * bundle): the in-memory bridge, with a READ-ONLY probe on `window.__REVAMP_MEMORY__` so a
 * test can inspect state. A test may seed initial state via `window.__REVAMP_MEMORY_SEED__`
 * before the page loads. Neither gives the page a way to change state.
 */
import type { AudienceBridge, HostBridge } from "./bridge";
import { createMemoryBridge, type MemoryBridge } from "./memory";
import { createTauriAudienceBridge, createTauriHostBridge } from "./tauri";

export type { AudienceBridge, HostBridge, PresentingSnapshot, Unsubscribe } from "./bridge";

type ProbeWindow = Window & {
  __TAURI_INTERNALS__?: unknown;
  __REVAMP_MEMORY_SEED__?: unknown;
  __REVAMP_MEMORY__?: { snapshot(): unknown; mutationCount(): number; audienceWheels(): unknown[] };
};

export function isTauri(): boolean {
  return typeof window !== "undefined" && (window as ProbeWindow).__TAURI_INTERNALS__ !== undefined;
}

let memory: MemoryBridge | undefined;
function pageMemoryBridge(): MemoryBridge {
  if (!memory) {
    const w = window as ProbeWindow;
    const mem = createMemoryBridge(w.__REVAMP_MEMORY_SEED__ ?? null);
    memory = mem;
    w.__REVAMP_MEMORY__ = Object.freeze({
      snapshot: () => mem.snapshot(),
      mutationCount: () => mem.mutations.length,
      // Session 16: read-only list of the wheel intents the audience page passed on.
      audienceWheels: () => mem.audienceWheels(),
    });
  }
  return memory;
}

/** For the host page entry only. */
export function getHostBridge(): HostBridge {
  return isTauri() ? createTauriHostBridge() : pageMemoryBridge().host;
}

/** For the audience page entry. Read-only by type and at runtime. */
export function getAudienceBridge(): AudienceBridge {
  return isTauri() ? createTauriAudienceBridge() : pageMemoryBridge().audience;
}

// Session 27: the tablet page's read-only bridge. The tablet page itself imports `./remote`
// directly, so its bundle carries no Tauri code.
export { createRemoteBridge } from "./remote";
export type { RemoteEvent, TabletBridge } from "./remote";
