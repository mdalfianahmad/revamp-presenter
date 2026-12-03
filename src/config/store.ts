/**
 * The config store (US-002): load once at start, hold the state, save through the bridge.
 *
 * - Missing file: seed, written at once (AC1). Damaged file: the bridge renamed it; seed is
 *   loaded and written (AC4). Lower version: migrated forward and written (AC5). Higher
 *   version: read-only, never written (AC6). Unknown keys stay (AC7).
 * - Saves are queued and run one after the other, so the file always equals the last save
 *   (AC3). The bridge writes through a temporary file and a rename (AC2).
 */
import type { HostBridge } from "../platform/bridge";
import { detailFromError, userMessage, type ErrorCode, type ErrorDetail } from "../log/errors";
import type { Logger } from "../log/report";
import { migrate, normalize, versionOf } from "./migrate";
import type { AppConfig } from "./schema";
import { CONFIG_VERSION, seedConfig } from "./seed";

export interface ConfigState {
  config: AppConfig;
  /** True when the file was made by a newer version: nothing is written (US-002-AC6). */
  readOnly: boolean;
  /** The problem found at start or at the last save, or null. */
  notice: ErrorCode | null;
  /** "<sentence> Code <CODE>." for `notice`, or null. */
  noticeMessage: string | null;
}

export type UpdateResult = { ok: true } | { ok: false; code: ErrorCode; message: string };

export interface ConfigStore {
  getState(): ConfigState;
  subscribe(listener: () => void): () => void;
  /** Apply `mutator` to a copy of the config, show it at once, and save. Resolves when saved. */
  update(mutator: (draft: AppConfig) => void): Promise<UpdateResult>;
}

/** N in `config.corrupt-N.json`, for the log. */
const corruptIndex = (name: string): number | undefined => {
  const m = /^config\.corrupt-(\d+)\.json$/.exec(name);
  return m ? Number(m[1]) : undefined;
};

const serialise = (c: AppConfig) => `${JSON.stringify(c, null, 2)}\n`;

export async function loadConfigStore(bridge: HostBridge, logger: Logger): Promise<ConfigStore> {
  let state: ConfigState = { config: seedConfig(), readOnly: false, notice: null, noticeMessage: null };
  const listeners = new Set<() => void>();
  let queue: Promise<unknown> = Promise.resolve();

  const setNotice = (code: ErrorCode | null, detail?: ErrorDetail) => {
    state = { ...state, notice: code, noticeMessage: code === null ? null : logger.report(code, detail) };
  };
  const emit = () => listeners.forEach((l) => l());
  const persist = (config: AppConfig): Promise<UpdateResult> => {
    const run = async (): Promise<UpdateResult> => {
      try {
        await bridge.configSave(serialise(config), CONFIG_VERSION);
        return { ok: true };
      } catch (e) {
        const detail = detailFromError(e);
        const code: ErrorCode = detail.cause === "CONFIG-NEWER" ? "CONFIG-NEWER" : "CONFIG-SAVE";
        const message = logger.report(code, detail);
        state = { ...state, notice: code, noticeMessage: message };
        emit();
        return { ok: false, code, message };
      }
    };
    const result = queue.then(run, run);
    queue = result;
    return result;
  };

  let loaded;
  try {
    loaded = await bridge.configLoad();
  } catch (e) {
    setNotice("CONFIG-READ", detailFromError(e));
    return makeStore();
  }

  if (loaded.status === "missing") {
    await persist(state.config);
  } else if (loaded.status === "corrupt") {
    setNotice("CONFIG-CORRUPT", { kind: "renamed", index: corruptIndex(loaded.renamedTo) });
    await persist(state.config);
  } else {
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(loaded.text) as Record<string, unknown>;
    } catch {
      // The bridge only returns text it checked; treat the impossible as damage.
      setNotice("CONFIG-CORRUPT", { kind: "unreadable" });
      await persist(state.config);
      return makeStore();
    }
    const version = versionOf(raw);
    if (version > CONFIG_VERSION) {
      state = { ...state, config: normalize(raw), readOnly: true };
      setNotice("CONFIG-NEWER", { version });
    } else {
      const migrated = version < CONFIG_VERSION;
      state = { ...state, config: normalize(migrate(raw)) };
      if (migrated) await persist(state.config);
    }
  }
  return makeStore();

  function makeStore(): ConfigStore {
    return {
      getState: () => state,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      async update(mutator) {
        if (state.readOnly) {
          return { ok: false, code: "CONFIG-NEWER", message: userMessage("CONFIG-NEWER") };
        }
        const draft = structuredClone(state.config);
        mutator(draft);
        state = { ...state, config: draft, notice: state.notice === "CONFIG-SAVE" ? null : state.notice, noticeMessage: state.notice === "CONFIG-SAVE" ? null : state.noticeMessage };
        emit();
        return persist(draft);
      },
    };
  }
}
