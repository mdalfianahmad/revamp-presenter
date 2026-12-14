/**
 * Update state for the host window (US-045, US-046): the running version, what the last check
 * found, whether the banner was put off with "Later", and the install's progress. Host-only: none
 * of it is presenting state, so it never reaches the audience (US-045-AC5). Nothing is saved:
 * "Later" lasts until the next app start (US-045-AC6).
 */
import { detailFromError } from "../log/errors";
import type { Logger } from "../log/report";
import type { HostBridge, UpdateInfo } from "../platform/bridge";
import { checkForUpdate, realWait, type CheckResult } from "./check";

export type CheckReport = { kind: "latest" } | { kind: "available"; version: string } | { kind: "failed"; message: string };

export type InstallState = { phase: "idle" } | { phase: "downloading"; percent: number | null } | { phase: "installing" } | { phase: "failed"; message: string };

export interface UpdatesState {
  /** The running version, once the native side has said it. */
  running: string | null;
  /** Whether updates install in the app (Windows and macOS, from the bridge; US-046-AC7). */
  canInstall: boolean;
  /** The newer version the last check found, if any. */
  available: string | null;
  /** "Later" was pressed. */
  dismissed: boolean;
  checking: boolean;
  /** What the last "Check for updates" press found (About card). */
  report: CheckReport | null;
  install: InstallState;
}

export interface UpdatesStore {
  getState(): UpdatesState;
  subscribe(listener: () => void): () => void;
  /** The check at start: once per window, only when `checkOnStart` is true. Failures are silent (logged). */
  start(checkOnStart: boolean): void;
  /** "Check for updates": the same check, its outcome reported in the About card. */
  checkNow(): Promise<void>;
  later(): void;
  /** "Install and restart". Does nothing unless the audience is idle (US-046-AC1). */
  install(audience: string): Promise<void>;
}

const CAUSE = /^([A-Z]+(?:-[A-Z0-9]+)+):/;

export function createUpdatesStore(bridge: HostBridge, logger: Logger, wait: (ms: number) => Promise<void> = realWait): UpdatesStore {
  let state: UpdatesState = { running: null, canInstall: false, available: null, dismissed: false, checking: false, report: null, install: { phase: "idle" } };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<UpdatesState>) => {
    state = { ...state, ...patch };
    for (const l of [...listeners]) l();
  };
  let info: Promise<UpdateInfo> | null = null;
  const loadInfo = () => {
    info ??= bridge.updateInfo().then((i) => {
      set({ running: i.version, canInstall: i.canInstall });
      return i;
    });
    return info;
  };
  // The About card shows the version even when no check runs.
  loadInfo().catch(() => undefined);

  const check = async (): Promise<CheckResult> => {
    set({ checking: true });
    let result: CheckResult;
    try {
      const { version, target } = await loadInfo();
      // A feed with no entry for this platform is no update (US-046-AC7).
      result = await checkForUpdate({ feed: () => bridge.updateFeed(), running: version, target: target ?? null, wait });
    } catch (e) {
      result = { kind: "failed", cause: CAUSE.exec(e instanceof Error ? e.message : String(e))?.[1] };
    }
    if (result.kind === "available") set({ available: result.version });
    set({ checking: false });
    return result;
  };
  const failure = (result: CheckResult): string | null => {
    if (result.kind === "failed") return logger.report("UPDATE-CHECK", result.cause ? { cause: result.cause } : {});
    if (result.kind === "malformed") return logger.report("UPDATE-CHECK", { kind: "unreadable" });
    return null;
  };

  let started = false;
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(checkOnStart) {
      if (started || !checkOnStart) return;
      started = true;
      void check().then(failure);
    },
    async checkNow() {
      if (state.checking) return;
      const result = await check();
      const message = failure(result);
      if (message) set({ report: { kind: "failed", message } });
      else if (result.kind === "available") set({ report: { kind: "available", version: result.version } });
      else set({ report: { kind: "latest" } });
    },
    later() {
      set({ dismissed: true });
    },
    async install(audience) {
      if (audience !== "idle" || !state.canInstall || !state.available || state.install.phase === "downloading" || state.install.phase === "installing") return;
      set({ install: { phase: "downloading", percent: null } });
      try {
        await bridge.updateInstall(({ downloaded, total }) => {
          const percent = total && total > 0 ? Math.min(100, Math.floor((downloaded * 100) / total)) : null;
          set({ install: { phase: "downloading", percent } });
        });
        // The native side restarts the app into the new version.
        set({ install: { phase: "installing" } });
      } catch (e) {
        const detail = detailFromError(e);
        const code = detail.cause === "UPDATE-SIGNATURE" ? "UPDATE-SIGNATURE" : "UPDATE-DOWNLOAD";
        set({ install: { phase: "failed", message: logger.report(code, detail) } });
      }
    },
  };
}

const stores = new WeakMap<HostBridge, UpdatesStore>();

/** The one update store of this window (one per bridge, so a remount does not check twice). */
export function updatesStoreFor(bridge: HostBridge, logger: Logger): UpdatesStore {
  let store = stores.get(bridge);
  if (!store) {
    store = createUpdatesStore(bridge, logger);
    stores.set(bridge, store);
  }
  return store;
}
