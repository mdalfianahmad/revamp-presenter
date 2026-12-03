/**
 * In-memory bridge. Every headless test uses it (CLAUDE.md). It records every state-changing
 * call in `mutations`, so a test can prove that something did NOT change state.
 */
import type { AudienceBridge, AudienceWindowSpec, ConfigLoadResult, HostBridge, MonitorReport, PresentingSnapshot, Unsubscribe } from "./bridge";

export interface MemoryOptions {
  /** Files in the config folder at start, by name (for example `config.json`). */
  files?: Record<string, string>;
  /** Delay in ms for the Nth `configSave` (1-based), to make saves finish out of order. */
  saveDelayMs?: (saveNumber: number) => number;
  /**
   * Session 4: the monitors at start. Default: a primary monitor holding the host window plus a
   * second display, the setup the app assumed before displays were detected (session 3,
   * `src/presenting/screen.ts`), so tests that do not name monitors keep that assumption.
   */
  monitors?: MonitorReport;
  /** Session 4: how long each `audienceApply` takes, in ms (to make applies overlap). */
  audienceApplyDelayMs?: number;
}

export interface MemoryBridge {
  readonly host: HostBridge;
  /** Frozen object with read-only methods only (US-001-AC3). */
  readonly audience: AudienceBridge;
  /** Names of state-changing calls, in order. */
  readonly mutations: readonly string[];
  /** Current presenting state (a deep copy). */
  snapshot(): PresentingSnapshot | null;
  /** The config folder: file name to text (a copy). */
  files(): Record<string, string>;
  /** Finished log lines, in order. */
  logLines(): string[];
  /** How many times "Open log folder" was used. */
  logFolderOpens(): number;
  /** Test control: the next `configSave` is killed after the temporary file is written. */
  killNextWriteAfterTemp(): void;
  /** Test control: called after the temporary file is written and before the rename. */
  onBetweenTempAndRename(listener: () => void): void;
  /** The host window's minimum size as last set, or null (session 3, US-049-AC4). */
  minWindowSize(): { width: number; height: number } | null;
  /** Session 4 test control: replace the connected monitors (a plug or an unplug). */
  setMonitors(report: MonitorReport): void;
  /** Session 4: the audience windows that exist now: none or one, as last applied. */
  audienceWindows(): AudienceWindowSpec[];
  /** Session 4: every spec `audienceApply` was given, in order. */
  audienceApplied(): AudienceWindowSpec[];
  /** Session 4: the most `audienceApply` calls that were ever running at the same time. */
  audienceMaxOverlap(): number;
  /** Session 4: how many times `listMonitors` was read. */
  monitorReads(): number;
  /** Session 4 test control: the person closes the audience window. False when there is none. */
  closeAudienceByUser(): boolean;
}

const copy = <T>(v: T): T => (v === null || v === undefined ? v : structuredClone(v));

const CONFIG = "config.json";
const TEMP = "config.json.tmp";

/** `configVersion` of a JSON object text; `undefined` when it is not a JSON object. */
function versionOf(text: string): number | null | undefined {
  try {
    const v: unknown = JSON.parse(text);
    if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
    const n = (v as { configVersion?: unknown }).configVersion;
    return typeof n === "number" && Number.isInteger(n) ? n : null;
  } catch {
    return undefined;
  }
}

export function createMemoryBridge(initial: PresentingSnapshot | null = null, options: MemoryOptions = {}): MemoryBridge {
  let state: PresentingSnapshot | null = copy(initial);
  const listeners = new Set<(s: PresentingSnapshot) => void>();
  const mutations: string[] = [];
  const files = new Map<string, string>(Object.entries(options.files ?? {}));
  const logLines: string[] = [];
  let logOpens = 0;
  let saves = 0;
  let killNext = false;
  const betweenListeners: (() => void)[] = [];
  let minSize: { width: number; height: number } | null = null;
  let monitors: MonitorReport = structuredClone(
    options.monitors ?? {
      monitors: [
        { name: "Screen", x: 0, y: 0, width: 1280, height: 800, scale: 1, primary: true },
        { name: "Second screen", x: 1280, y: 0, width: 1920, height: 1080, scale: 1, primary: false },
      ],
      hostIndex: 0,
    },
  );
  let audienceWindow: AudienceWindowSpec | null = null;
  const applied: AudienceWindowSpec[] = [];
  let running = 0;
  let maxOverlap = 0;
  let reads = 0;
  const closedListeners = new Set<() => void>();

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
    configLoad: async (): Promise<ConfigLoadResult> => {
      const text = files.get(CONFIG);
      if (text === undefined) return { status: "missing" };
      if (versionOf(text) !== undefined) return { status: "text", text };
      let n = 1;
      while (files.has(`config.corrupt-${n}.json`)) n++;
      const renamedTo = `config.corrupt-${n}.json`;
      files.set(renamedTo, text);
      files.delete(CONFIG);
      mutations.push("configRenameCorrupt");
      return { status: "corrupt", renamedTo };
    },
    configSave: async (text: string, knownVersion: number) => {
      const n = ++saves;
      if (versionOf(text) === undefined) throw new Error("CONFIG-SAVE: config text is not a JSON object");
      const existing = files.get(CONFIG);
      const found = existing === undefined ? undefined : versionOf(existing);
      if (typeof found === "number" && found > knownVersion) {
        throw new Error(`CONFIG-NEWER: config on disk has newer configVersion ${found}`);
      }
      mutations.push("configSave");
      files.set(TEMP, text);
      const delay = options.saveDelayMs?.(n) ?? 0;
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      for (const l of betweenListeners) l();
      if (killNext) {
        killNext = false;
        throw new Error("CONFIG-SAVE: write killed before rename");
      }
      files.set(CONFIG, text);
      files.delete(TEMP);
    },
    logAppend: async (line: string) => {
      mutations.push("logAppend");
      logLines.push(line);
    },
    openLogFolder: async () => {
      mutations.push("openLogFolder");
      logOpens++;
    },
    setMinWindowSize: async (width: number, height: number) => {
      minSize = { width, height };
    },
    listMonitors: async (): Promise<MonitorReport> => {
      reads++;
      return structuredClone(monitors);
    },
    // Models the Rust side: one window, created or changed in place, destroyed for `none`.
    // Destroying it here is the app's doing, so no user-close event follows.
    audienceApply: async (spec: AudienceWindowSpec) => {
      mutations.push("audienceApply");
      running++;
      maxOverlap = Math.max(maxOverlap, running);
      try {
        if ((options.audienceApplyDelayMs ?? 0) > 0) await new Promise((r) => setTimeout(r, options.audienceApplyDelayMs));
        applied.push(structuredClone(spec));
        audienceWindow = spec.kind === "none" ? null : structuredClone(spec);
      } finally {
        running--;
      }
    },
    onAudienceClosedByUser: async (listener: () => void): Promise<Unsubscribe> => {
      closedListeners.add(listener);
      return () => closedListeners.delete(listener);
    },
  });

  return {
    host,
    audience,
    get mutations() {
      return [...mutations];
    },
    snapshot: () => copy(state),
    files: () => Object.fromEntries(files),
    logLines: () => [...logLines],
    logFolderOpens: () => logOpens,
    killNextWriteAfterTemp: () => {
      killNext = true;
    },
    onBetweenTempAndRename: (listener) => {
      betweenListeners.push(listener);
    },
    minWindowSize: () => (minSize ? { ...minSize } : null),
    setMonitors: (report) => {
      monitors = structuredClone(report);
    },
    audienceWindows: () => (audienceWindow ? [structuredClone(audienceWindow)] : []),
    audienceApplied: () => structuredClone(applied),
    audienceMaxOverlap: () => maxOverlap,
    monitorReads: () => reads,
    closeAudienceByUser: () => {
      if (!audienceWindow) return false;
      audienceWindow = null;
      for (const l of [...closedListeners]) l();
      return true;
    },
  };
}
