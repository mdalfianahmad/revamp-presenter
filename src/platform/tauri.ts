/** Tauri implementation of the bridge. The only module that imports `@tauri-apps/*`. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AudienceBridge, ConfigLoadResult, HostBridge, PresentingSnapshot } from "./bridge";

/** Must equal `PRESENTING_EVENT` in `src-tauri/src/lib.rs`. */
export const PRESENTING_EVENT = "presenting://state";

export function createTauriAudienceBridge(): AudienceBridge {
  return Object.freeze({
    kind: "tauri" as const,
    requestPresenting: () => invoke<PresentingSnapshot | null>("presenting_get"),
    onPresenting: (listener: (s: PresentingSnapshot) => void) =>
      listen<PresentingSnapshot>(PRESENTING_EVENT, (e) => listener(e.payload)),
  });
}

export function createTauriHostBridge(): HostBridge {
  return Object.freeze({
    ...createTauriAudienceBridge(),
    publishPresenting: (state: PresentingSnapshot) => invoke<void>("presenting_publish", { state }),
    configLoad: () => invoke<ConfigLoadResult>("config_load"),
    configSave: (text: string, knownVersion: number) => invoke<void>("config_save", { text, knownVersion }),
    logAppend: (line: string) => invoke<void>("log_append", { line }),
    openLogFolder: () => invoke<void>("log_open_folder"),
  });
}
