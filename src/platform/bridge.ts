/**
 * The platform bridge: the ONLY way app code reaches Tauri or the OS (CLAUDE.md).
 * No `@tauri-apps/*` import is allowed outside `src/platform/`.
 *
 * Two implementations:
 * - `memory.ts`: in-memory, used by every headless test and by the bundle when it runs
 *   outside Tauri (Playwright contract tests).
 * - `tauri.ts`: the real one.
 *
 * Extension convention (SESSIONS.md): later sessions ADD methods to these interfaces and to
 * both implementations. They never change or remove an existing method.
 *
 * Window split: the audience page receives an `AudienceBridge`, which has no method that
 * changes state (US-001-AC3). Only the host page receives a `HostBridge`.
 */

export type Unsubscribe = () => void;

/**
 * Presenting state as carried between windows. Its type is owned by area F
 * (`src/presenting/`); the bridge carries it as an opaque JSON value.
 */
export type PresentingSnapshot = unknown;

/** What the audience page may do: read and listen. Nothing here changes state. */
export interface AudienceBridge {
  readonly kind: "memory" | "tauri";
  /** The last published presenting state, or null when nothing has been published. */
  requestPresenting(): Promise<PresentingSnapshot | null>;
  /** Called with every newly published presenting state. */
  onPresenting(listener: (state: PresentingSnapshot) => void): Promise<Unsubscribe>;
}

/** What the host page may do: everything the audience may, plus publishing state. */
export interface HostBridge extends AudienceBridge {
  publishPresenting(state: PresentingSnapshot): Promise<void>;
}
