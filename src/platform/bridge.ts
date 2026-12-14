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

// Session 4: the displays area owns these shapes; the bridge only carries them.
export type { AudienceWindowSpec, Monitor, MonitorReport } from "../displays/types";
import type { AudienceWindowSpec, MonitorReport } from "../displays/types";
import type { BundledPdfSource } from "../qasidah/source";

/**
 * Presenting state as carried between windows. Its type is owned by area F
 * (`src/presenting/`); the bridge carries it as an opaque JSON value.
 */
export type PresentingSnapshot = unknown;

/** What the audience page may do: read, listen, and pass a wheel intent on. Nothing here changes state. */
export interface AudienceBridge {
  readonly kind: "memory" | "tauri";
  /** The last published presenting state, or null when nothing has been published. */
  requestPresenting(): Promise<PresentingSnapshot | null>;
  /** Called with every newly published presenting state. */
  onPresenting(listener: (state: PresentingSnapshot) => void): Promise<Unsubscribe>;
  /**
   * Session 16 (PRD US-001-AC3, its one exception, approved by Alfian on 4 December 2026): pass a
   * mouse or trackpad wheel intent over live text to the host. It changes no state: the host's
   * presenting reducer decides. The native side refuses it from any window but the audience.
   */
  sendWheel(intent: WheelIntent): Promise<void>;
}

/** Session 16: a wheel intent from the audience window: `WheelEvent.deltaY` and `deltaMode` as given. */
export interface WheelIntent {
  deltaY: number;
  deltaMode: number;
}

/** Result of reading `config.json` (US-002). The text is exactly what is stored. */
export type ConfigLoadResult =
  | { status: "missing" }
  | { status: "text"; text: string }
  | { status: "corrupt"; renamedTo: string };

/**
 * Session 5: a page fetched by the native side (US-011-AC1): HTTP status, content type and the
 * body as text. A non-2xx status is a response, not an error.
 */
export interface PageResponse {
  status: number;
  contentType: string;
  body: string;
}

/** Session 5: what `pdfSave` reports once the copy is complete (US-016-AC2). */
export interface PdfSaved {
  /** The stored file name in the app-data PDF folder. */
  file: string;
  /** When the copy completed, ISO 8601 (from the native side's clock). */
  picked: string;
}

/** Session 6: an image held by the offline cache: its content type and exact bytes. */
export interface CachedImage {
  contentType: string;
  bytes: Uint8Array;
}

/** Session 6: what the offline cache holds now (completed files only). */
export interface CacheStats {
  pages: number;
  images: number;
  bytes: number;
}

/** What the host page may do: everything the audience may, plus publishing state. */
export interface HostBridge extends AudienceBridge {
  publishPresenting(state: PresentingSnapshot): Promise<void>;
  /** Read `config.json`. A file that is not a JSON object is renamed to `config.corrupt-N.json`. */
  configLoad(): Promise<ConfigLoadResult>;
  /**
   * Save `config.json` through a temporary file and a rename. Rejects with a message starting
   * `CONFIG-NEWER` when the file on disk has a configVersion above `knownVersion`, and nothing
   * is written.
   */
  configSave(text: string, knownVersion: number): Promise<void>;
  /** Append one finished log line (US-003). */
  logAppend(line: string): Promise<void>;
  /** Open the log folder in the OS file manager (the criterion is manual). */
  openLogFolder(): Promise<void>;
  /** Session 3: the smallest size the host window can be resized to, in logical pixels (US-049-AC4). */
  setMinWindowSize(width: number, height: number): Promise<void>;
  /** Session 4: the connected monitors and which one holds the host window (positions and sizes in physical pixels). */
  listMonitors(): Promise<MonitorReport>;
  /**
   * Session 4: make the audience window match `spec`: create it, move it or change it, or close it
   * (`none`). There is never more than one audience window. The app closing or moving the window
   * this way is not a user close: no `onAudienceClosedByUser` event follows.
   */
  audienceApply(spec: AudienceWindowSpec): Promise<void>;
  /** Session 4: called when the person closes the audience window (not when `audienceApply` does). */
  onAudienceClosedByUser(listener: () => void): Promise<Unsubscribe>;
  /**
   * Session 5: GET a resource page on the native side (US-011). Only http and https; rejects
   * with a message starting `PAGE-URL-SCHEME` (no request made), `PAGE-FETCH-TIMEOUT` (15 s) or
   * `PAGE-OFFLINE` (no connection).
   */
  fetchPage(url: string): Promise<PageResponse>;
  /**
   * Session 5: copy a picked PDF into the app-data PDF folder under a new name, through a
   * temporary file and a rename (US-016-AC2). `keep` is the file the slot records now; it is
   * never touched, older copies of the slot are removed. Rejects with `PDF-INVALID` when the
   * bytes are not a PDF and `PDF-SAVE` when the copy fails; nothing is recorded either way.
   */
  pdfSave(slot: string, bytes: Uint8Array, keep: string | null): Promise<PdfSaved>;
  /** Session 5: the bytes of a stored PDF. Rejects with `PDF-MISSING` when it is not there. */
  pdfRead(file: string): Promise<Uint8Array>;
  /**
   * Session 6: the offline cache (US-042, US-043). Pages are keyed by their whole URL, images by
   * their URL without the query string. Every write goes through a temporary file and a rename,
   * so a failed write leaves the previous copy intact (US-042-AC3).
   *
   * The stored record of a page, as JSON text `{url, fetchedAt, body}`, or null when there is no
   * copy (or the file is damaged).
   */
  cachePageGet(url: string): Promise<string | null>;
  /**
   * Store `body` (JSON text) as the copy of the page at `url`. The native side stamps the record
   * with the fetch date and answers it. Rejects with `CACHE-` and the reason when the write fails.
   */
  cachePagePut(url: string, body: string): Promise<{ fetchedAt: string }>;
  /** The cached image for `url`, or null. */
  cacheImageGet(url: string): Promise<CachedImage | null>;
  /**
   * Fetch the image at `url` natively and store it (the bytes never cross the bridge). Rejects with a
   * message starting `PAGE-URL-SCHEME`, `PAGE-FETCH-TIMEOUT`, `PAGE-OFFLINE`, `PAGE-404` or
   * `PAGE-HTTP` when it cannot be fetched, and `CACHE-` when it cannot be stored.
   */
  cacheImageFetch(url: string): Promise<{ contentType: string; bytes: number }>;
  cacheStats(): Promise<CacheStats>;
  /** The "last prepared" record as JSON text `{preparedAt, body}`, or null. */
  cacheStateGet(): Promise<string | null>;
  /** Store the "last prepared" `body` (JSON text), stamped with the date and time; answers the stamp. */
  cacheStatePut(body: string): Promise<{ preparedAt: string }>;
  /**
   * Session 7: the exact bytes of a file bundled with the app, by its path in the bundle (the
   * Quran files named in `src/quran/files.ts`). Read only: nothing in the bridge writes a bundled file
   * (US-019-AC6). Rejects with a message starting `BUNDLE-MISSING` when the file is not there.
   */
  readBundled(path: string): Promise<Uint8Array>;
  /** Session 7: the audience window's inner size in CSS pixels, or null when there is none. */
  audienceViewport(): Promise<AudienceViewport | null>;
  /**
   * Session 7: open an https link in the system browser (US-027-AC1). Rejects with a message
   * starting `OPEN-URL` for anything that is not an https link, without starting anything.
   */
  openExternal(url: string): Promise<void>;
  /**
   * Session 8: open the Sunnah surface (US-037): a separate web surface inside the host window,
   * over `spec.bounds`, loading `spec.url` (SPIKES.md (b): a child webview, or an owned window
   * when that cannot be made). There is at most one; opening again replaces it. `spec.script` runs
   * before the page's scripts and again after each page load; navigation to a host not in
   * `spec.allowedHosts` is blocked and reported as a `blocked` event. The surface gets no app
   * API (US-014-AC5). Rejects with a message starting `SUNNAH-NAV` (URL not allowed, nothing
   * opened) or `SUNNAH-SURFACE` (it could not be made).
   */
  sunnahOpen(spec: SunnahSurfaceSpec): Promise<void>;
  /** Session 8: move or resize the Sunnah surface (CSS pixels of the host page). No-op without one. */
  sunnahSetBounds(bounds: SurfaceBounds): Promise<void>;
  /** Session 8: show or hide the Sunnah surface without reloading it. No-op without one. */
  sunnahSetVisible(visible: boolean): Promise<void>;
  /** Session 8: the script used from the next page load on (US-037-AC3). No-op without a surface. */
  sunnahSetScript(script: string): Promise<void>;
  /** Session 8: close the Sunnah surface. No-op without one. */
  sunnahClose(): Promise<void>;
  /** Session 8: page loads and blocked navigations of the Sunnah surface. */
  onSunnahEvent(listener: (event: SunnahEvent) => void): Promise<Unsubscribe>;
  /**
   * Session 8: capture the host window as the person sees it, Sunnah surface included
   * (US-039-AC1; SPIKES.md (c)). Rejects with a message starting `SHOT-CAPTURE` when the window
   * cannot be captured (for example no Screen Recording permission on macOS).
   */
  captureWindow(): Promise<WindowCapture>;
  /** Session 8: put a PNG on the system clipboard as an image (US-039-AC4). Rejects with `SHOT-COPY`. */
  clipboardWritePng(png: Uint8Array): Promise<void>;
  /**
   * Session 9: the running app's version (the one in package.json, US-044-AC2) and whether this
   * platform installs updates in the app (Windows and macOS, PRD 8.6; US-046-AC7 as amended on
   * 14 December 2026). Session 31 added `target`.
   */
  updateInfo(): Promise<UpdateInfo>;
  /**
   * Session 9: the update feed's text (`latest.json` at the configured URL), fetched natively
   * (US-045). Rejects with a message starting `UPDATE-NOT-CONFIGURED` (no updater public key in
   * the app), `UPDATE-OFFLINE`, `UPDATE-TIMEOUT` or `UPDATE-HTTP`.
   */
  updateFeed(): Promise<string>;
  /**
   * Session 9: download, verify and install the update the feed offers, then restart into it
   * (US-046). Progress goes to `onProgress`. Refused while the audience is live or black.
   * Rejects with a message starting `UPDATE-SIGNATURE` when the file's signature does not verify
   * against the app's public key (nothing installed), `UPDATE-DOWNLOAD` when the download fails
   * or is cut off (the installed version stays), or `UPDATE-BUSY` while presenting.
   */
  updateInstall(onProgress: (progress: UpdateProgress) => void): Promise<void>;
  /**
   * Session 9: the person closed the host window while the audience is live or black; the
   * native side kept the window open and asks the host page to confirm (US-047-AC2).
   */
  onQuitRequested(listener: () => void): Promise<Unsubscribe>;
  /** Session 9: quit the app: the audience window closes with it (US-047-AC1, AC2). */
  appQuit(): Promise<void>;
  /** Session 16: wheel intents the audience window passed on (`AudienceBridge.sendWheel`). */
  onAudienceWheel(listener: (intent: WheelIntent) => void): Promise<Unsubscribe>;
  /**
   * Session 17: the exact bytes of a PDF bundled with the app, by its bundled-source identifier
   * (`QASIDAH_PDF` in `src/qasidah/source.ts`: the installer's resources, not the web bundle). Host
   * window only, read only. Rejects with a message starting `BUNDLE-MISSING` when it is not there.
   */
  readPackagedPdf(source: BundledPdfSource): Promise<Uint8Array>;
  /**
   * Session 20 (Alfian's request, 5 December 2026): copy the PDF of a qasidah added in the app into
   * the app-data PDF store (the `pdfSave` machinery, US-016-AC2) under a new `qasidah-<n>.pdf` name,
   * through a temporary file and a rename; no other stored file is touched. Answers once the copy is
   * complete (the caller records the qasidah only then); read it back with `pdfRead`. Rejects with
   * `PDF-INVALID` when the bytes are not a PDF and `PDF-SAVE` when the copy fails, leaving no file.
   * The new name is never one in `taken` (the files the app's records name, even when one is missing).
   */
  qasidahPdfAdd(bytes: Uint8Array, taken: string[]): Promise<PdfSaved>;
  /**
   * Session 20: delete an added qasidah's copy (`qasidah-<n>.pdf` names only; one already gone is
   * not an error). Rejects with `PDF-MISSING` for any other name and `PDF-SAVE` when it cannot delete.
   */
  qasidahPdfRemove(file: string): Promise<void>;
  /**
   * Session 26: turn tablet displays on or off (PRD "Shared contracts", Tablet displays;
   * `src-tauri/src/remote.rs`, host window only). Port and name always go together. Answers the
   * remote status afterwards: a port that cannot be opened is `running` false with `REMOTE-PORT`;
   * a name that cannot be announced is `running` true, `name` null, `REMOTE-NAME`. Rejects, with
   * nothing changed and nothing announced, with a message starting `REMOTE-PORT` or `REMOTE-NAME`
   * when the port or the name breaks the config rules.
   */
  remoteApply(settings: RemoteSettings): Promise<RemoteStatus>;
  /** Session 26: the remote status now. */
  remoteStatus(): Promise<RemoteStatus>;
  /** Session 26: every change of the remote status (start, stop, tablets joining or leaving). */
  onRemoteStatus(listener: (status: RemoteStatus) => void): Promise<Unsubscribe>;
}

/** Session 26: the `remote` config keys `remoteApply` takes (PRD "Shared contracts"). */
export interface RemoteSettings {
  enabled: boolean;
  port: number;
  name: string;
}

/** Session 26: the remote status (PRD "Shared contracts", Tablet displays). */
export interface RemoteStatus {
  running: boolean;
  port: number;
  /** The laptop's non-loopback IPv4 addresses, dotted. */
  addresses: string[];
  /** Open streams. */
  clients: number;
  /** The announced name, or null when announcing failed or the server is off. */
  name: string | null;
  error: "REMOTE-PORT" | "REMOTE-NO-NETWORK" | "REMOTE-START" | "REMOTE-NAME" | null;
}

/** Session 9: see `HostBridge.updateInfo`. */
export interface UpdateInfo {
  version: string;
  canInstall: boolean;
  /**
   * Session 31: the key the native updater looks up in the feed's `platforms` (`{os}-{arch}`, for
   * example `darwin-aarch64` or `windows-x86_64`), or null where it knows none.
   */
  target: string | null;
}

/** Session 9: bytes of the update downloaded so far, and the total when the server sent it. */
export interface UpdateProgress {
  downloaded: number;
  total: number | null;
}

/** Session 8: a rectangle in CSS pixels of the host page (its top left is the window's content origin). */
export interface SurfaceBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Session 8: what `sunnahOpen` needs. */
export interface SunnahSurfaceSpec {
  url: string;
  bounds: SurfaceBounds;
  /** Evaluated in the surface before page scripts and after each load (the hide stylesheet). */
  script: string;
  allowedHosts: string[];
  /** Start shown or hidden (the view shows it once the first load has finished). */
  visible: boolean;
}

/** Session 8: what the Sunnah surface reports to the host page. */
export type SunnahEvent =
  | { type: "load"; phase: "started" | "finished"; url: string }
  | { type: "blocked"; url: string };

/**
 * Session 8: a capture of the host window. `png` is the whole captured image; the window's
 * content (the host page) is the `inner` rectangle placed at `inner - outer` inside it. All
 * positions and sizes are physical pixels; `scale` is the window's scale factor.
 */
export interface WindowCapture {
  png: Uint8Array;
  scale: number;
  image: { width: number; height: number };
  outer: { x: number; y: number };
  inner: { x: number; y: number; width: number; height: number };
}

/** Session 7: a size in CSS pixels. */
export interface AudienceViewport {
  width: number;
  height: number;
}
