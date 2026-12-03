/**
 * In-memory bridge. Every headless test uses it (CLAUDE.md). It records every state-changing
 * call in `mutations`, so a test can prove that something did NOT change state.
 */
import type { AudienceBridge, HostBridge, PresentingSnapshot, Unsubscribe } from "./bridge";

export interface MemoryBridge {
  readonly host: HostBridge;
  /** Frozen object with read-only methods only (US-001-AC3). */
  readonly audience: AudienceBridge;
  /** Names of state-changing calls, in order. */
  readonly mutations: readonly string[];
  /** Current presenting state (a deep copy). */
  snapshot(): PresentingSnapshot | null;
}

const copy = <T>(v: T): T => (v === null || v === undefined ? v : structuredClone(v));

export function createMemoryBridge(initial: PresentingSnapshot | null = null): MemoryBridge {
  let state: PresentingSnapshot | null = copy(initial);
  const listeners = new Set<(s: PresentingSnapshot) => void>();
  const mutations: string[] = [];

  const audience: AudienceBridge = Object.freeze({
    kind: "memory" as const,
    requestPresenting: async () => copy(state),
    onPresenting: async (listener: (s: PresentingSnapshot) => void): Promise<Unsubscribe> => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });

  const host: HostBridge = Object.freeze({
    ...audience,
    publishPresenting: async (next: PresentingSnapshot) => {
      mutations.push("publishPresenting");
      state = copy(next);
      for (const l of listeners) l(copy(next));
    },
  });

  return {
    host,
    audience,
    get mutations() {
      return [...mutations];
    },
    snapshot: () => copy(state),
  };
}
