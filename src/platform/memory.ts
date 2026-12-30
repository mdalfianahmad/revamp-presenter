/**
 * In-memory bridge. Every headless test uses it (CLAUDE.md). It records every state-changing
 * call in `mutations`, so a test can prove that something did NOT change state.
 */
import type { AudienceBridge, AudienceViewport, AudienceWindowSpec, CachedImage, CacheStats, ConfigLoadResult, HostBridge, MonitorReport, PageResponse, PdfSaved, PresentingSnapshot, Unsubscribe } from "./bridge";
import type { SunnahEvent, SunnahSurfaceSpec, SurfaceBounds, WindowCapture } from "./bridge";
import type { UpdateInfo, UpdateProgress, WheelIntent } from "./bridge";
import type { RemoteSettings, RemoteStatus } from "./bridge";
import { version as packageVersion } from "../../package.json";
import { fetchBundled, isHttpsLink } from "./bundled";
import { isAllowedNavigation, isAllowedUrl } from "../sunnah/hosts";
import { PACKAGED_PDFS, type PackagedPdfSource } from "../pdf/packaged";

/**
 * Session 8: how the modelled Sunnah surface's page loads end: `finish` (started, then
 * finished), `stall` (started, never finished; `sunnahFinishLoad` ends it).
 */
export type MemorySunnahLoad = "finish" | "stall";

/** Session 8: the modelled Sunnah surface as it is now. It always lives in the host window. */
export interface MemorySunnahSurface {
  window: "host";
  url: string;
  bounds: SurfaceBounds;
  script: string;
  allowedHosts: string[];
  visible: boolean;
}

/** Session 8: a capture as browser tests write it before the page loads (PNG in base64). */
export type MemoryCaptureSource = Omit<WindowCapture, "png"> & { base64: string };

/** Session 5: a page as the in-memory bridge serves it, or the failure it simulates. */
export type MemoryPage = PageResponse | { error: "offline" | "timeout" };

/**
 * Session 6: an image as the in-memory bridge serves it to `cacheImageFetch`, or the failure it
 * simulates. A URL not listed is answered as offline.
 */
export type MemoryImage = { contentType: string; bytes: Uint8Array } | { error: "offline" | "timeout" | "not-found" | "http" };

/** Session 6: the same table as the browser tests write it before the page loads (bytes in base64). */
export type MemoryImageSource = { contentType: string; base64: string } | { error: "offline" | "timeout" | "not-found" | "http" };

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
  /**
   * Session 5: pages `fetchPage` serves, by exact URL. A URL not listed is answered as offline.
   * When this is not given, the table is read from `window.__REVAMP_MEMORY_PAGES__` at call time
   * (browser tests of the production bundle set it before the page loads).
   */
  pages?: Record<string, MemoryPage>;
  /**
   * Session 6: images `cacheImageFetch` serves, by exact URL. When this is not given, the table is
   * read from `window.__REVAMP_MEMORY_IMAGES__` at call time (browser tests of the production bundle).
   */
  images?: Record<string, MemoryImage>;
  /** Session 5: stored PDFs at start, by file name. */
  pdfFiles?: Record<string, Uint8Array>;
  /** Session 5: the clock that dates a completed PDF copy (default: the system clock). */
  clock?: { now(): Date };
  /**
   * Session 7: the bundled files `readBundled` serves, by path (the paths in
   * `src/quran/files.ts`).
   * When this is not given, the file is fetched from the page's own origin (the production
   * bundle in browser tests).
   */
  bundled?: Record<string, Uint8Array>;
  /**
   * Session 7: what `audienceViewport` answers. When this is not given it is worked out from the
   * modelled audience window: a fullscreen window is its monitor's size divided by its scale, the
   * fallback window its own size, no window null.
   */
  audienceViewport?: AudienceViewport | null;
  /** Session 8: how Sunnah page loads end (default `finish`). */
  sunnahLoad?: MemorySunnahLoad;
  /**
   * Session 8: what `captureWindow` answers, or the failure it simulates. When this is not given
   * it is read from `window.__REVAMP_MEMORY_CAPTURE__` at call time (browser tests); with
   * neither, the capture fails with `SHOT-CAPTURE`.
   */
  capture?: WindowCapture | { error: string };
  /**
   * Session 9: the modelled updater. When this is not given it is read from
   * `window.__REVAMP_MEMORY_UPDATE__` at call time (browser tests of the production bundle); with
   * neither, the app runs the package.json version, can install, and the feed offers nothing newer.
   */
  update?: MemoryUpdate;
  /**
   * Session 26: the modelled tablet server (`presenter_core::remote::controller`). Ports in
   * `busyPorts` are used by another program; `addresses` are the laptop's (default one,
   * `192.168.1.10`); with `nameFails` the name cannot be announced.
   */
  remote?: { busyPorts?: number[]; addresses?: string[]; nameFails?: boolean };
}

/** Session 9: what `updateFeed` answers: the feed's text, a failure, or no answer (yet). */
export type MemoryFeed = { text: string } | { error: string } | { pending: true };

/** Session 9: how `updateInstall` goes: progress chunks (bytes), then success or an error. */
export interface MemoryInstall {
  chunks?: number[];
  total?: number | null;
  /** Fail after the chunks with this message (for example `UPDATE-SIGNATURE: ...`). */
  error?: string;
  /** Stop after the chunks until `releaseInstall` (to see the progress shown meanwhile). */
  hold?: boolean;
}

/** Session 9: the modelled updater (see `MemoryOptions.update`). */
export interface MemoryUpdate {
  /** The running version (default: package.json's). Tests use fixture versions (US-045-AC9). */
  version?: string;
  /** Whether updates install in the app (Windows and macOS). Default true. */
  canInstall?: boolean;
  /** Session 31: the updater's platform key (`UpdateInfo.target`). Default `windows-x86_64`. */
  target?: string | null;
  /** Default: a feed naming the running version (nothing newer). */
  feed?: MemoryFeed;
  /** Default: two chunks of 50 bytes out of 100, then success. */
  install?: MemoryInstall;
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
  /** Session 5: every URL `fetchPage` was asked for, in order (refused ones included). */
  fetchCalls(): string[];
  /** Session 5 test control: serve `page` for `url` from now on. */
  setPage(url: string, page: MemoryPage): void;
  /** Session 5: the stored PDFs now, by file name (copies). Temporary files end in `.tmp`. */
  pdfFiles(): Record<string, Uint8Array>;
  /**
   * Session 5 test control: the next `pdfSave` is killed after half the temporary file is written.
   * Session 20: or the next `qasidahPdfAdd` fails midway (its temporary file is removed).
   */
  killNextPdfCopy(): void;
  /** Session 5 test control: delete a stored PDF (as if removed from disk). */
  removePdf(file: string): void;
  /** Session 6: the cached page records by URL (JSON text, as stored). */
  cachePages(): Record<string, string>;
  /** Session 6: the cached images by key (the URL without its query string). */
  cacheImages(): Record<string, CachedImage>;
  /** Session 6: the "last prepared" record text, or null. */
  cacheState(): string | null;
  /** Session 6: leftover temporary cache files, by name (a killed write leaves one). */
  cacheTemps(): string[];
  /**
   * Session 6 test control: the next cache write (of this kind, default any) is killed after half
   * its temporary file is written.
   */
  killNextCacheWrite(kind?: "page" | "image" | "state" | "any"): void;
  /** Session 6: every URL `cacheImageFetch` was asked for, in order. */
  imageFetchCalls(): string[];
  /** Session 6 test control: serve `image` for `url` from now on. */
  setImage(url: string, image: MemoryImage): void;
  /** Session 6 test control: put a page record in the cache as if an earlier run had stored it. */
  seedCachePage(url: string, fetchedAt: string, body: string): void;
  /** Session 7: every link `openExternal` was asked to open, in order (refused ones included). */
  externalOpens(): string[];
  /** Session 8: the Sunnah surface now, or null when there is none (a copy). */
  sunnahSurface(): MemorySunnahSurface | null;
  /** Session 8: how many times a Sunnah surface was created. */
  sunnahOpens(): number;
  /** Session 8: every page load that finished in the surface, with the script injected after it. */
  sunnahLoads(): Array<{ url: string; script: string }>;
  /** Session 8: every navigation the surface blocked, by URL. */
  sunnahBlocked(): string[];
  /**
   * Session 8 test control: the person follows a link in the surface. A URL whose host is not
   * allowed is blocked (and reported); otherwise it loads. False when there is no surface or the
   * navigation was blocked.
   */
  sunnahNavigate(url: string): boolean;
  /** Session 8 test control: how later loads end. */
  setSunnahLoad(load: MemorySunnahLoad): void;
  /** Session 8 test control: finish a stalled load now. False when none is pending. */
  sunnahFinishLoad(): boolean;
  /**
   * Session 8: the Sunnah and screenshot bridge calls in order (`captureWindow`,
   * `sunnahSetVisible:false`, ...), so a test can check the order of the screenshot flow.
   */
  platformCalls(): string[];
  /** Session 8 test control: what the next and later `captureWindow` calls answer. */
  setCapture(capture: WindowCapture | { error: string }): void;
  /** Session 8: the PNGs put on the clipboard, in order. */
  clipboardPngs(): Uint8Array[];
  /** Session 8 test control: the next `clipboardWritePng` fails. */
  failNextClipboardWrite(): void;
  /** Session 9: how many times the update feed was requested. */
  updateFeedRequests(): number;
  /** Session 9 test control: what later `updateFeed` calls answer. */
  setUpdateFeed(feed: MemoryFeed): void;
  /** Session 9 test control: answer every feed request still waiting (a late answer). */
  answerPendingFeed(text: string): void;
  /** Session 9 test control: how the next `updateInstall` calls go. */
  setUpdateInstall(install: MemoryInstall): void;
  /** Session 9 test control: let a held `updateInstall` finish. */
  releaseInstall(): void;
  /** Session 9: updates installed (then the app restarts into them), in order: the feed version. */
  updateInstalls(): string[];
  /** Session 9: how many times the app quit (`appQuit`, or a host close while idle). */
  appQuits(): number;
  /** Session 16: the wheel intents the audience page passed on (`sendWheel`), in order. Not a mutation: they change no state. */
  audienceWheels(): WheelIntent[];
  /**
   * Session 9 test control: the person closes the host window. As the native side does: while
   * the audience is idle the app quits (`quit`); while live or black the window stays open and
   * the host page is asked to confirm (`asked`).
   */
  requestHostClose(): "quit" | "asked";
  /** Session 26: whether the modelled tablet server is listening. */
  remoteRunning(): boolean;
  /** Session 26: name announcements in order, `announce <name>:<port>` or `withdraw`. */
  remoteAnnouncements(): string[];
  /** Test control: tablets open or close streams (ignored while the server is off). */
  setRemoteClients(count: number): void;
  /**
   * Session 28 test control: the laptop joins or leaves networks. Like the native side, no status
   * event is sent for it: the next `remoteStatus` answers the new addresses.
   */
  setRemoteAddresses(addresses: string[]): void;
}

/** Same rules as `presenter_core::remote::rules` (PRD "Shared contracts", Tablet displays). */
const REMOTE_PORT_MIN = 1024;
const REMOTE_PORT_MAX = 65535;
const REMOTE_DEFAULT_PORT = 8317;
const REMOTE_NAME_RULE = /^(?!-)[a-z0-9-]{1,32}(?<!-)$/;
const MEMORY_ADDRESSES = ["192.168.1.10"];

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
const PDF_SLOTS = ["remind", "btb-zikir", "btb-dua", "hadrah-basaudan"];

/** Same rule as `presenter_core::pdf_store::is_pdf_header`: the file starts with "%PDF-". */
function hasPdfHeader(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((b, i) => bytes[i] === b);
}

/** Same check as the Rust `check_scheme`. */
function fetchable(url: string): boolean {
  const lower = url.slice(0, 8).toLowerCase();
  return lower.startsWith("https://") || lower.startsWith("http://");
}

/** Same rule as `without_query` in `presenter_core::cache`: the URL up to its first "?" or "#". */
function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

const fromBase64 = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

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
  const pageTable = new Map<string, MemoryPage>(Object.entries(options.pages ?? {}));
  const fetches: string[] = [];
  const pdfs = new Map<string, Uint8Array>(Object.entries(options.pdfFiles ?? {}).map(([k, v]) => [k, new Uint8Array(v)]));
  let killPdf = false;
  const clock = options.clock ?? { now: () => new Date() };
  const cachePageFiles = new Map<string, string>();
  const cacheImageFiles = new Map<string, CachedImage>();
  const cacheTempFiles = new Set<string>();
  let cacheState: string | null = null;
  const imageTable = new Map<string, MemoryImage>(Object.entries(options.images ?? {}));
  const imageFetches: string[] = [];
  let killCache: "page" | "image" | "state" | "any" | null = null;
  const opened: string[] = [];
  let sunnah: MemorySunnahSurface | null = null;
  let sunnahOpenCount = 0;
  let sunnahLoadMode: MemorySunnahLoad = options.sunnahLoad ?? "finish";
  let sunnahPending: string | null = null;
  const sunnahLoadLog: Array<{ url: string; script: string }> = [];
  const sunnahBlockedLog: string[] = [];
  const sunnahListeners = new Set<(e: SunnahEvent) => void>();
  const calls: string[] = [];
  let captureAnswer: WindowCapture | { error: string } | undefined = options.capture;
  const clipboard: Uint8Array[] = [];
  let failClipboard = false;
  const remoteOptions = options.remote ?? {};
  let remoteAddresses = [...(remoteOptions.addresses ?? MEMORY_ADDRESSES)];
  let remote = { running: false, port: REMOTE_DEFAULT_PORT, clients: 0, name: null as string | null, error: null as RemoteStatus["error"] };
  const remoteAnnounced: string[] = [];
  const remoteListeners = new Set<(s: RemoteStatus) => void>();
  const remoteStatusNow = (): RemoteStatus => ({
    ...remote,
    addresses: [...remoteAddresses],
    error: !remote.running ? remote.error : remoteAddresses.length === 0 ? "REMOTE-NO-NETWORK" : remote.error,
  });
  const tellRemote = () => {
    const status = remoteStatusNow();
    for (const l of [...remoteListeners]) l(structuredClone(status));
    return status;
  };
  const emitSunnah = (event: SunnahEvent) => {
    // Delivered after the call that caused it returns, as the native events are.
    queueMicrotask(() => {
      for (const l of [...sunnahListeners]) l(structuredClone(event));
    });
  };
  /** Models the native side: the page starts loading; when it finishes, the current script is injected. */
  const sunnahFinish = () => {
    if (!sunnah || sunnahPending === null) return false;
    const url = sunnahPending;
    sunnahPending = null;
    sunnahLoadLog.push({ url, script: sunnah.script });
    emitSunnah({ type: "load", phase: "finished", url });
    return true;
  };
  const sunnahLoadUrl = (url: string) => {
    if (!sunnah) return;
    sunnah.url = url;
    sunnahPending = url;
    emitSunnah({ type: "load", phase: "started", url });
    if (sunnahLoadMode === "finish") sunnahFinish();
  };
  const captureFor = (): WindowCapture | { error: string } | undefined => {
    if (captureAnswer) return captureAnswer;
    const global = (globalThis as { __REVAMP_MEMORY_CAPTURE__?: MemoryCaptureSource }).__REVAMP_MEMORY_CAPTURE__;
    if (!global) return undefined;
    const { base64, ...rest } = global;
    return { ...rest, png: fromBase64(base64) };
  };
  /** Models `Cache::write_atomic`: a killed write leaves a temporary file and the old copy. */
  const killCacheWrite = (kind: "page" | "image" | "state", name: string) => {
    if (killCache === null || (killCache !== "any" && killCache !== kind)) return;
    killCache = null;
    cacheTempFiles.add(`${name}.tmp`);
    throw new Error("CACHE-IO: write killed before the rename");
  };
  const imageFor = (url: string): MemoryImage | undefined => {
    if (imageTable.has(url)) return imageTable.get(url);
    if (options.images) return undefined;
    const global = (globalThis as { __REVAMP_MEMORY_IMAGES__?: Record<string, MemoryImageSource> }).__REVAMP_MEMORY_IMAGES__;
    if (!global || !Object.prototype.hasOwnProperty.call(global, url)) return undefined;
    const source = global[url];
    return "error" in source ? source : { contentType: source.contentType, bytes: fromBase64(source.base64) };
  };
  const pageFor = (url: string): MemoryPage | undefined => {
    if (pageTable.has(url)) return pageTable.get(url);
    if (options.pages) return undefined;
    const global = (globalThis as { __REVAMP_MEMORY_PAGES__?: Record<string, MemoryPage> }).__REVAMP_MEMORY_PAGES__;
    return global && Object.prototype.hasOwnProperty.call(global, url) ? global[url] : undefined;
  };

  // Session 16: wheel intents from the audience page reach the host's listeners, as the native
  // side does: a copy of a well-formed intent only, and no state change.
  const wheels: WheelIntent[] = [];
  const wheelListeners = new Set<(intent: WheelIntent) => void>();
  const audience: AudienceBridge = Object.freeze({
    kind: "memory" as const,
    requestPresenting: async () => copy(state),
    onPresenting: async (listener: (s: PresentingSnapshot) => void): Promise<Unsubscribe> => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sendWheel: async (intent: WheelIntent) => {
      const sent = { deltaY: intent.deltaY, deltaMode: intent.deltaMode };
      wheels.push(sent);
      for (const l of [...wheelListeners]) l({ ...sent });
    },
  });

  // Session 9: the modelled updater and quit handling.
  type UpdateWindow = Window & { __REVAMP_MEMORY_UPDATE__?: MemoryUpdate };
  const updateOptions = (): MemoryUpdate =>
    options.update ?? (typeof window !== "undefined" ? (window as UpdateWindow).__REVAMP_MEMORY_UPDATE__ : undefined) ?? {};
  let feedAnswer: MemoryFeed | undefined;
  let installAnswer: MemoryInstall | undefined;
  let feedRequests = 0;
  const pendingFeeds: ((text: string) => void)[] = [];
  const installed: string[] = [];
  const heldInstalls: (() => void)[] = [];
  let quits = 0;
  const quitListeners = new Set<() => void>();
  const runningVersion = () => updateOptions().version ?? packageVersion;
  const presentingMode = () => {
    const mode = state && typeof state === "object" ? (state as { audience?: unknown }).audience : undefined;
    return typeof mode === "string" ? mode : "idle";
  };
  const feedText = (feed: MemoryFeed | undefined): string | null => (feed && "text" in feed ? feed.text : null);
  const currentFeed = (): MemoryFeed =>
    feedAnswer ??
    updateOptions().feed ?? {
      text: JSON.stringify({ version: runningVersion(), notes: "", pub_date: "2026-01-01T00:00:00Z", platforms: {} }),
    };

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
    // Session 5: models `src-tauri/src/fetch.rs`.
    fetchPage: async (url: string): Promise<PageResponse> => {
      fetches.push(url);
      if (!fetchable(url)) throw new Error("PAGE-URL-SCHEME: only http and https links are fetched");
      const page = pageFor(url);
      if (!page || "error" in page) {
        if (page?.error === "timeout") throw new Error("PAGE-FETCH-TIMEOUT: no complete answer within the time limit");
        throw new Error("PAGE-OFFLINE: no connection");
      }
      return { ...page };
    },
    // Session 5: models `presenter_core::pdf_store` (copy to a new name, temp then rename).
    pdfSave: async (slot: string, bytes: Uint8Array, keep: string | null): Promise<PdfSaved> => {
      if (!PDF_SLOTS.includes(slot)) throw new Error("PDF-SAVE: unknown slot");
      if (!hasPdfHeader(bytes)) throw new Error("PDF-INVALID: not a PDF file");
      mutations.push("pdfSave");
      let n = 1;
      while (pdfs.has(`${slot}-${n}.pdf`)) n++;
      const file = `${slot}-${n}.pdf`;
      if (killPdf) {
        killPdf = false;
        pdfs.set(`${file}.tmp`, bytes.slice(0, Math.floor(bytes.length / 2)));
        throw new Error("PDF-SAVE: copy killed before it completed");
      }
      pdfs.set(`${file}.tmp`, new Uint8Array(bytes));
      pdfs.set(file, pdfs.get(`${file}.tmp`)!);
      pdfs.delete(`${file}.tmp`);
      for (const name of [...pdfs.keys()]) {
        if (name.startsWith(`${slot}-`) && name.endsWith(".pdf") && name !== file && name !== keep) pdfs.delete(name);
      }
      return { file, picked: clock.now().toISOString() };
    },
    pdfRead: async (file: string): Promise<Uint8Array> => {
      const bytes = pdfs.get(file);
      if (!bytes || file.endsWith(".tmp")) throw new Error("PDF-MISSING: no such stored PDF");
      return new Uint8Array(bytes);
    },
    // Session 6: models `presenter_core::cache` and `src-tauri/src/cache.rs`.
    cachePageGet: async (url: string): Promise<string | null> => cachePageFiles.get(url) ?? null,
    cachePagePut: async (url: string, body: string): Promise<{ fetchedAt: string }> => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new Error("CACHE-RECORD: the body is not JSON");
      }
      mutations.push("cachePagePut");
      killCacheWrite("page", `pages/${url}`);
      const fetchedAt = clock.now().toISOString();
      cachePageFiles.set(url, JSON.stringify({ url, fetchedAt, body: parsed }));
      return { fetchedAt };
    },
    cacheImageGet: async (url: string): Promise<CachedImage | null> => {
      const found = cacheImageFiles.get(withoutQuery(url));
      return found ? { contentType: found.contentType, bytes: new Uint8Array(found.bytes) } : null;
    },
    cacheImageFetch: async (url: string) => {
      imageFetches.push(url);
      if (!fetchable(url)) throw new Error("PAGE-URL-SCHEME: only http and https links are fetched");
      const image = imageFor(url);
      if (!image || "error" in image) {
        const error = image && "error" in image ? image.error : "offline";
        if (error === "timeout") throw new Error("PAGE-FETCH-TIMEOUT: no complete answer within the time limit");
        if (error === "not-found") throw new Error("PAGE-404: the image was not found");
        if (error === "http") throw new Error("PAGE-HTTP: the image request answered 503");
        throw new Error("PAGE-OFFLINE: no connection");
      }
      mutations.push("cacheImageFetch");
      killCacheWrite("image", `images/${withoutQuery(url)}`);
      cacheImageFiles.set(withoutQuery(url), { contentType: image.contentType, bytes: new Uint8Array(image.bytes) });
      return { contentType: image.contentType, bytes: image.bytes.length };
    },
    cacheStats: async (): Promise<CacheStats> => {
      let bytes = 0;
      for (const text of cachePageFiles.values()) bytes += new TextEncoder().encode(text).length;
      for (const image of cacheImageFiles.values()) bytes += image.bytes.length + image.contentType.length + 1;
      return { pages: cachePageFiles.size, images: cacheImageFiles.size, bytes };
    },
    cacheStateGet: async () => cacheState,
    cacheStatePut: async (body: string): Promise<{ preparedAt: string }> => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new Error("CACHE-RECORD: the body is not JSON");
      }
      mutations.push("cacheStatePut");
      killCacheWrite("state", "state.json");
      const preparedAt = clock.now().toISOString();
      cacheState = JSON.stringify({ preparedAt, body: parsed });
      return { preparedAt };
    },
    // Session 7: bundled files are read only; there is no method that writes one.
    readBundled: async (path: string): Promise<Uint8Array> => {
      if (!options.bundled) return fetchBundled(path);
      const bytes = Object.prototype.hasOwnProperty.call(options.bundled, path) ? options.bundled[path] : undefined;
      if (!bytes) throw new Error("BUNDLE-MISSING: no such bundled file");
      return new Uint8Array(bytes);
    },
    audienceViewport: async (): Promise<AudienceViewport | null> => {
      if (options.audienceViewport !== undefined) return options.audienceViewport ? { ...options.audienceViewport } : null;
      if (!audienceWindow || audienceWindow.kind === "none") return null;
      if (audienceWindow.kind === "fallback") return { width: audienceWindow.width, height: audienceWindow.height };
      const m = audienceWindow.monitor;
      return { width: m.width / m.scale, height: m.height / m.scale };
    },
    openExternal: async (url: string) => {
      opened.push(url);
      if (!isHttpsLink(url)) throw new Error("OPEN-URL: only https links are opened");
      mutations.push("openExternal");
    },
    // Session 8: models `src-tauri/src/sunnah.rs`: one surface, always in the host window.
    sunnahOpen: async (spec: SunnahSurfaceSpec) => {
      calls.push("sunnahOpen");
      if (!isAllowedUrl(spec.url, spec.allowedHosts)) throw new Error("SUNNAH-NAV: the address is not an allowed host");
      sunnahOpenCount++;
      sunnahPending = null;
      sunnah = {
        window: "host",
        url: spec.url,
        bounds: { ...spec.bounds },
        script: spec.script,
        allowedHosts: [...spec.allowedHosts],
        visible: spec.visible,
      };
      sunnahLoadUrl(spec.url);
    },
    sunnahSetBounds: async (bounds: SurfaceBounds) => {
      calls.push("sunnahSetBounds");
      if (sunnah) sunnah.bounds = { ...bounds };
    },
    sunnahSetVisible: async (visible: boolean) => {
      calls.push(`sunnahSetVisible:${visible}`);
      if (sunnah) sunnah.visible = visible;
    },
    sunnahSetScript: async (script: string) => {
      calls.push("sunnahSetScript");
      if (sunnah) sunnah.script = script;
    },
    sunnahClose: async () => {
      calls.push("sunnahClose");
      sunnah = null;
      sunnahPending = null;
    },
    onSunnahEvent: async (listener: (event: SunnahEvent) => void): Promise<Unsubscribe> => {
      sunnahListeners.add(listener);
      return () => sunnahListeners.delete(listener);
    },
    captureWindow: async (): Promise<WindowCapture> => {
      calls.push("captureWindow");
      const answer = captureFor();
      if (!answer) throw new Error("SHOT-CAPTURE: no capture in the in-memory bridge");
      if ("error" in answer) throw new Error(answer.error);
      return { ...structuredClone(answer), png: new Uint8Array(answer.png) };
    },
    clipboardWritePng: async (png: Uint8Array) => {
      calls.push("clipboardWritePng");
      if (failClipboard) {
        failClipboard = false;
        throw new Error("SHOT-COPY: the clipboard refused the image");
      }
      clipboard.push(new Uint8Array(png));
    },
    updateInfo: async (): Promise<UpdateInfo> => ({
      version: runningVersion(),
      canInstall: updateOptions().canInstall ?? true,
      target: updateOptions().target === undefined ? "windows-x86_64" : updateOptions().target!,
    }),
    updateFeed: (): Promise<string> => {
      feedRequests++;
      const feed = currentFeed();
      if ("pending" in feed) return new Promise<string>((resolve) => pendingFeeds.push(resolve));
      if ("error" in feed) return Promise.reject(new Error(feed.error));
      return Promise.resolve(feed.text);
    },
    updateInstall: async (onProgress: (progress: UpdateProgress) => void): Promise<void> => {
      if (!(updateOptions().canInstall ?? true)) throw new Error("UPDATE-UNSUPPORTED: updates install in the app on Windows and macOS only");
      if (presentingMode() !== "idle") throw new Error("UPDATE-BUSY: stop presenting first");
      const plan = installAnswer ?? updateOptions().install ?? { chunks: [50, 50], total: 100 };
      let downloaded = 0;
      for (const chunk of plan.chunks ?? []) {
        await Promise.resolve();
        downloaded += chunk;
        onProgress({ downloaded, total: plan.total ?? null });
      }
      if (plan.hold) await new Promise<void>((resolve) => heldInstalls.push(resolve));
      if (plan.error) throw new Error(plan.error);
      mutations.push("updateInstall");
      const version = feedText(currentFeed());
      installed.push(version ? String((JSON.parse(version) as { version?: unknown }).version) : "");
    },
    onQuitRequested: async (listener: () => void): Promise<Unsubscribe> => {
      quitListeners.add(listener);
      return () => quitListeners.delete(listener);
    },
    appQuit: async () => {
      mutations.push("appQuit");
      quits++;
      audienceWindow = null;
    },
    onAudienceWheel: async (listener: (intent: WheelIntent) => void): Promise<Unsubscribe> => {
      wheelListeners.add(listener);
      return () => wheelListeners.delete(listener);
    },
    // Session 17: the PDFs packed with the app, from `options.bundled` by its path, else fetched from
    // the page's origin (browser tests route that path to the file). Read only.
    readPackagedPdf: async (source: PackagedPdfSource): Promise<Uint8Array> => {
      calls.push(`readPackagedPdf:${source}`);
      if (!Object.prototype.hasOwnProperty.call(PACKAGED_PDFS, source)) throw new Error("BUNDLE-MISSING: no such bundled PDF");
      const path = PACKAGED_PDFS[source];
      if (!options.bundled) return fetchBundled(path);
      const bytes = Object.prototype.hasOwnProperty.call(options.bundled, path) ? options.bundled[path] : undefined;
      if (!bytes) throw new Error("BUNDLE-MISSING: no such bundled file");
      return new Uint8Array(bytes);
    },
    // Session 20: models `PdfStore::save_added` and `remove_added` (`presenter_core::pdf_store`).
    qasidahPdfAdd: async (bytes: Uint8Array, taken: string[]): Promise<PdfSaved> => {
      if (!hasPdfHeader(bytes)) throw new Error("PDF-INVALID: not a PDF file");
      mutations.push("qasidahPdfAdd");
      for (const name of [...pdfs.keys()]) if (/^qasidah-\d+\.pdf\.tmp$/.test(name)) pdfs.delete(name);
      let n = 1;
      while (pdfs.has(`qasidah-${n}.pdf`) || taken.includes(`qasidah-${n}.pdf`)) n++;
      const file = `qasidah-${n}.pdf`;
      if (killPdf) {
        // A copy that fails midway: its temporary file is removed and no stored name is made.
        killPdf = false;
        throw new Error("PDF-SAVE: copy failed before it completed");
      }
      pdfs.set(file, new Uint8Array(bytes));
      return { file, picked: clock.now().toISOString() };
    },
    qasidahPdfRemove: async (file: string): Promise<void> => {
      if (!/^qasidah-\d{1,12}\.pdf$/.test(file)) throw new Error("PDF-MISSING: not a stored PDF name");
      mutations.push("qasidahPdfRemove");
      pdfs.delete(file);
    },
    // Session 26: models `RemoteController::apply` (`presenter_core::remote::controller`).
    remoteApply: async ({ enabled, port, name }: RemoteSettings): Promise<RemoteStatus> => {
      if (!Number.isInteger(port) || port < REMOTE_PORT_MIN || port > REMOTE_PORT_MAX) throw new Error("REMOTE-PORT: the port must be a whole number from 1024 to 65535");
      if (!REMOTE_NAME_RULE.test(name)) throw new Error("REMOTE-NAME: the name must be 1 to 32 lowercase letters, numbers or hyphens");
      mutations.push("remoteApply");
      const withdraw = () => {
        if (remote.name !== null) remoteAnnounced.push("withdraw");
        remote.name = null;
      };
      if (!enabled) {
        withdraw();
        remote = { running: false, port, clients: 0, name: null, error: null };
      } else if ((remoteOptions.busyPorts ?? []).includes(port)) {
        withdraw();
        remote = { running: false, port, clients: 0, name: null, error: "REMOTE-PORT" };
      } else {
        const restarted = !remote.running || remote.port !== port;
        if (remote.name !== name || restarted) {
          withdraw();
          if (remoteOptions.nameFails) remote.error = "REMOTE-NAME";
          else {
            remoteAnnounced.push(`announce ${name}:${port}`);
            remote.name = name;
            remote.error = null;
          }
        }
        remote = { ...remote, running: true, port, clients: restarted ? 0 : remote.clients };
      }
      return tellRemote();
    },
    remoteStatus: async (): Promise<RemoteStatus> => remoteStatusNow(),
    onRemoteStatus: async (listener: (status: RemoteStatus) => void): Promise<Unsubscribe> => {
      remoteListeners.add(listener);
      return () => remoteListeners.delete(listener);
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
    fetchCalls: () => [...fetches],
    setPage: (url, page) => {
      pageTable.set(url, page);
    },
    pdfFiles: () => Object.fromEntries([...pdfs].map(([k, v]) => [k, new Uint8Array(v)])),
    killNextPdfCopy: () => {
      killPdf = true;
    },
    removePdf: (file) => {
      pdfs.delete(file);
    },
    cachePages: () => Object.fromEntries(cachePageFiles),
    cacheImages: () => Object.fromEntries([...cacheImageFiles].map(([k, v]) => [k, { contentType: v.contentType, bytes: new Uint8Array(v.bytes) }])),
    cacheState: () => cacheState,
    cacheTemps: () => [...cacheTempFiles],
    killNextCacheWrite: (kind = "any") => {
      killCache = kind;
    },
    imageFetchCalls: () => [...imageFetches],
    setImage: (url, image) => {
      imageTable.set(url, image);
    },
    seedCachePage: (url, fetchedAt, body) => {
      cachePageFiles.set(url, JSON.stringify({ url, fetchedAt, body: JSON.parse(body) }));
    },
    externalOpens: () => [...opened],
    sunnahSurface: () => (sunnah ? structuredClone(sunnah) : null),
    sunnahOpens: () => sunnahOpenCount,
    sunnahLoads: () => structuredClone(sunnahLoadLog),
    sunnahBlocked: () => [...sunnahBlockedLog],
    sunnahNavigate: (url) => {
      if (!sunnah) return false;
      if (!isAllowedNavigation(url, sunnah.allowedHosts)) {
        sunnahBlockedLog.push(url);
        emitSunnah({ type: "blocked", url });
        return false;
      }
      sunnahLoadUrl(url);
      return true;
    },
    setSunnahLoad: (load) => {
      sunnahLoadMode = load;
    },
    sunnahFinishLoad: () => sunnahFinish(),
    platformCalls: () => [...calls],
    setCapture: (capture) => {
      captureAnswer = capture;
    },
    clipboardPngs: () => clipboard.map((c) => new Uint8Array(c)),
    failNextClipboardWrite: () => {
      failClipboard = true;
    },
    updateFeedRequests: () => feedRequests,
    setUpdateFeed: (feed) => {
      feedAnswer = feed;
    },
    answerPendingFeed: (text) => {
      for (const resolve of pendingFeeds.splice(0)) resolve(text);
    },
    setUpdateInstall: (install) => {
      installAnswer = install;
    },
    releaseInstall: () => {
      for (const resolve of heldInstalls.splice(0)) resolve();
    },
    updateInstalls: () => [...installed],
    appQuits: () => quits,
    audienceWheels: () => wheels.map((w) => ({ ...w })),
    remoteRunning: () => remote.running,
    remoteAnnouncements: () => [...remoteAnnounced],
    setRemoteClients: (count) => {
      if (!remote.running) return;
      remote.clients = count;
      tellRemote();
    },
    setRemoteAddresses: (addresses) => {
      remoteAddresses = [...addresses];
    },
    requestHostClose: () => {
      if (presentingMode() === "idle") {
        quits++;
        audienceWindow = null;
        return "quit";
      }
      for (const l of [...quitListeners]) l();
      return "asked";
    },
  };
}
