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
}

/** Session 7: a size in CSS pixels. */
export interface AudienceViewport {
  width: number;
  height: number;
}
