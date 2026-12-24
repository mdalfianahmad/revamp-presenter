/**
 * The tablet page's bridge (PRD area K, US-052): reads the live stream of the tablet server and
 * hands it to the page. It is an audience-side bridge and has no method that sends anything: no
 * POST, no form, and its wheel method does nothing (US-052-AC12). The page runs in a plain
 * browser, so nothing here imports Tauri.
 *
 * The stream is read with `EventSource` (contract test `tests/contract/us-052-event-source.spec.ts`).
 * The page does not rely on the browser's own reconnect: on any error the source is closed and
 * opened again after `retryMs` on a timer the page injects, without limit (US-052-AC9).
 *
 * `kind` is "tablet": `AudienceBridge.kind` is `"memory" | "tauri"` and `bridge.ts` is not this
 * session's file, so this is an `AudienceBridge` in every method and differs only in that tag
 * (NOTES.md, session 27).
 */
import { fillKept } from "./step";
import type { AudienceBridge, PresentingSnapshot, Unsubscribe, WheelIntent } from "./bridge";

/** What every stream event carries (PRD "Shared contracts": the remote view). */
export interface RemoteEvent {
  /** The audience view, images as `/asset/<id>`; null when nothing has been published. */
  view: unknown;
  /** The audience window's inner size in CSS pixels at that publish, or null. */
  stage: { width: number; height: number } | null;
  /** The app version that served the page. */
  build: string;
}

/** An event as it is on the stream: `kept` names the payload values left out because they are those of the event before it (S33-lag). */
export interface StreamEvent extends RemoteEvent {
  kept?: string[];
}

/** The part of `EventSource` the bridge uses. */
export interface StreamSource {
  onopen: ((e: Event) => void) | null;
  onmessage: ((e: MessageEvent<string>) => void) | null;
  onerror: ((e: Event) => void) | null;
  close(): void;
}

/** Timers the page injects, so tests move time by hand. */
export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const browserTimers: Timers = {
  set: (fn, ms) => window.setTimeout(fn, ms),
  clear: (handle) => window.clearTimeout(handle as number),
};

export interface RemoteBridgeOptions {
  streamPath: string;
  retryMs: number;
  openStream?: (path: string) => StreamSource;
  timers?: Timers;
}

export interface TabletBridge extends Omit<AudienceBridge, "kind"> {
  readonly kind: "tablet";
  /** Called with every well-formed event, in order. */
  onRemote(listener: (event: RemoteEvent) => void): Promise<Unsubscribe>;
  /** Called with true when the stream opens and false when it is lost. */
  onConnection(listener: (connected: boolean) => void): Promise<Unsubscribe>;
  /** Start reading (idempotent). */
  connect(): void;
  /** Stop reading for good: no more retries, no more calls to listeners. */
  close(): void;
}

const isStage = (v: unknown): v is { width: number; height: number } => {
  if (typeof v !== "object" || v === null) return false;
  const { width, height } = v as Record<string, unknown>;
  return typeof width === "number" && typeof height === "number" && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
};

/** The event in a stream message, or null when it is not `{view, stage, build}`. Strings are never touched. */
export function parseRemoteEvent(text: string): StreamEvent | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const { view, stage, build, kept } = raw as Record<string, unknown>;
  if (view === undefined || stage === undefined || typeof build !== "string") return null;
  if (kept !== undefined && !(Array.isArray(kept) && kept.every((k) => typeof k === "string"))) return null;
  return { view, stage: isStage(stage) ? { width: stage.width, height: stage.height } : null, build, ...(kept ? { kept: kept as string[] } : {}) };
}

export function createRemoteBridge(options: RemoteBridgeOptions): TabletBridge {
  const openStream = options.openStream ?? ((path: string) => new EventSource(path) as unknown as StreamSource);
  const timers = options.timers ?? browserTimers;
  const remoteListeners = new Set<(e: RemoteEvent) => void>();
  const presentingListeners = new Set<(s: PresentingSnapshot) => void>();
  const connectionListeners = new Set<(c: boolean) => void>();
  let lastView: unknown = null;
  /** The last view of the open stream, which the next step is filled from. */
  let streamView: unknown = null;
  let source: StreamSource | null = null;
  let retry: unknown;
  let closed = false;
  let connected = false;

  const setConnected = (next: boolean) => {
    if (connected === next) return;
    connected = next;
    for (const l of [...connectionListeners]) l(next);
  };

  const lost = (s: StreamSource) => {
    s.close();
    source = null;
    setConnected(false);
    retry = timers.set(open, options.retryMs);
  };

  const open = () => {
    retry = undefined;
    streamView = null;
    if (closed) return;
    const s = openStream(options.streamPath);
    source = s;
    s.onopen = () => {
      if (source === s && !closed) setConnected(true);
    };
    s.onmessage = (e) => {
      if (source !== s || closed) return;
      const parsed = parseRemoteEvent(e.data);
      if (!parsed) return;
      const { kept, ...event } = parsed;
      if (kept) {
        event.view = fillKept(streamView, { state: event.view, kept });
        // Nothing to fill it from: start again, as the first event of a stream is always whole.
        if (event.view === null) return lost(s);
      }
      streamView = event.view;
      lastView = event.view;
      for (const l of [...remoteListeners]) l(event);
      for (const l of [...presentingListeners]) l(event.view);
    };
    s.onerror = () => {
      if (source === s && !closed) lost(s);
    };
  };

  const subscribe = <T>(set: Set<T>, listener: T): Promise<Unsubscribe> => {
    set.add(listener);
    return Promise.resolve(() => void set.delete(listener));
  };

  return Object.freeze({
    kind: "tablet" as const,
    requestPresenting: async () => lastView,
    onPresenting: (listener: (s: PresentingSnapshot) => void) => subscribe(presentingListeners, listener),
    // Read only: a wheel over the tablet is never passed on (US-052-AC12).
    sendWheel: async (_intent: WheelIntent) => {},
    onRemote: (listener: (e: RemoteEvent) => void) => subscribe(remoteListeners, listener),
    onConnection: (listener: (c: boolean) => void) => subscribe(connectionListeners, listener),
    connect: () => {
      if (closed || source || retry !== undefined) return;
      open();
    },
    close: () => {
      closed = true;
      if (retry !== undefined) timers.clear(retry);
      retry = undefined;
      source?.close();
      source = null;
    },
  });
}
