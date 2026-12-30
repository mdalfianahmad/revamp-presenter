/** Tauri implementation of the bridge. The only module that imports `@tauri-apps/*`. */
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { getCurrentWindow, Window } from "@tauri-apps/api/window";
import type { SunnahEvent, SunnahSurfaceSpec, SurfaceBounds, WindowCapture } from "./bridge";
import type { AudienceBridge, AudienceViewport, AudienceWindowSpec, CachedImage, CacheStats, ConfigLoadResult, HostBridge, MonitorReport, PageResponse, PdfSaved, PresentingSnapshot } from "./bridge";
import type { UpdateInfo, UpdateProgress, WheelIntent } from "./bridge";
import type { RemoteSettings, RemoteStatus } from "./bridge";
import { fetchBundled } from "./bundled";
import { createPublisher, createReceiver } from "./step";
import type { PackagedPdfSource } from "../pdf/packaged";

/** Session 9: must equal `QUIT_REQUESTED_EVENT` in `src-tauri/src/lifecycle.rs`. */
export const QUIT_REQUESTED_EVENT = "lifecycle://quit-requested";

/** Must equal `PRESENTING_EVENT` in `src-tauri/src/lib.rs`. */
export const PRESENTING_EVENT = "presenting://state";

/** Session 16: must equal `AUDIENCE_WHEEL_EVENT` in `src-tauri/src/audience_wheel.rs`. */
export const AUDIENCE_WHEEL_EVENT = "audience://wheel";

/** Must equal `AUDIENCE_CLOSED_EVENT` in `src-tauri/src/windows.rs`. */
export const AUDIENCE_CLOSED_EVENT = "audience://closed-by-user";

/** Session 8: must equal `SUNNAH_EVENT` in `src-tauri/src/sunnah.rs`. */
export const SUNNAH_EVENT = "sunnah://event";

/**
 * Session 8: `screenshot_capture` answers raw bytes: one line of JSON (everything in
 * `WindowCapture` but the PNG), a newline, then the PNG.
 */
async function captureWindow(): Promise<WindowCapture> {
  const raw = new Uint8Array(await invoke<ArrayBuffer>("screenshot_capture"));
  const cut = raw.indexOf(0x0a);
  if (cut === -1) throw new Error("SHOT-CAPTURE: the capture answer has no header");
  const head = JSON.parse(new TextDecoder().decode(raw.subarray(0, cut))) as Omit<WindowCapture, "png">;
  return { ...head, png: raw.slice(cut + 1) };
}

/** Session 26: must equal `REMOTE_STATUS_EVENT` in `src-tauri/src/remote.rs`. */
export const REMOTE_STATUS_EVENT = "remote://status";

/** Session 7: must equal `AUDIENCE_LABEL` in `src-tauri/core/src/windows.rs`. */
export const AUDIENCE_WINDOW_LABEL = "audience";

export function createTauriAudienceBridge(): AudienceBridge {
  // Page turns and scroll steps arrive without the content that did not change (S33-lag).
  const receiver = createReceiver(() => invoke<PresentingSnapshot | null>("presenting_get"));
  return Object.freeze({
    kind: "tauri" as const,
    requestPresenting: () => receiver.request(),
    onPresenting: (listener: (s: PresentingSnapshot) => void) =>
      listen<PresentingSnapshot>(PRESENTING_EVENT, (e) => receiver.receive(e.payload, listener)),
    sendWheel: (intent: WheelIntent) => invoke<void>("audience_wheel", { intent }),
  });
}

export function createTauriHostBridge(): HostBridge {
  return Object.freeze({
    ...createTauriAudienceBridge(),
    publishPresenting: createPublisher((args) => invoke<void>("presenting_publish", args)),
    configLoad: () => invoke<ConfigLoadResult>("config_load"),
    configSave: (text: string, knownVersion: number) => invoke<void>("config_save", { text, knownVersion }),
    logAppend: (line: string) => invoke<void>("log_append", { line }),
    openLogFolder: () => invoke<void>("log_open_folder"),
    // Session 3: permission `core:window:allow-set-min-size` (capabilities/host.json).
    setMinWindowSize: (width: number, height: number) => getCurrentWindow().setMinSize(new LogicalSize(width, height)),
    // Session 4: commands in `src-tauri/src/windows.rs`, permissions `allow-monitors-list` and `allow-audience-apply`.
    listMonitors: () => invoke<MonitorReport>("monitors_list"),
    audienceApply: (spec: AudienceWindowSpec) => invoke<void>("audience_apply", { spec }),
    onAudienceClosedByUser: (listener: () => void) => listen<null>(AUDIENCE_CLOSED_EVENT, () => listener()),
    // Session 5: `src-tauri/src/fetch.rs` and `src-tauri/src/pdf_store.rs`, host window only.
    fetchPage: (url: string) => invoke<PageResponse>("page_fetch", { url }),
    // The PDF bytes travel as a raw IPC body (no JSON encoding); slot and kept file as headers.
    pdfSave: (slot: string, bytes: Uint8Array, keep: string | null) =>
      invoke<PdfSaved>("pdf_save", bytes, { headers: { "x-pdf-slot": slot, "x-pdf-keep": keep ?? "" } }),
    pdfRead: async (file: string) => new Uint8Array(await invoke<ArrayBuffer>("pdf_read", { file })),
    // Session 6: `src-tauri/src/cache.rs`, host window only. An image comes back raw as
    // `<content type>\n<bytes>`; an empty body means there is no copy.
    cachePageGet: (url: string) => invoke<string | null>("cache_page_get", { url }),
    cachePagePut: (url: string, body: string) => invoke<{ fetchedAt: string }>("cache_page_put", { url, body }),
    cacheImageGet: async (url: string): Promise<CachedImage | null> => {
      const raw = new Uint8Array(await invoke<ArrayBuffer>("cache_image_get", { url }));
      const cut = raw.indexOf(0x0a);
      if (raw.length === 0 || cut === -1) return null;
      return { contentType: new TextDecoder().decode(raw.subarray(0, cut)), bytes: raw.subarray(cut + 1) };
    },
    cacheImageFetch: (url: string) => invoke<{ contentType: string; bytes: number }>("cache_image_fetch", { url }),
    cacheStats: () => invoke<CacheStats>("cache_stats"),
    cacheStateGet: () => invoke<string | null>("cache_state_get"),
    cacheStatePut: (body: string) => invoke<{ preparedAt: string }>("cache_state_put", { body }),
    // Session 7: the Quran data is part of the embedded web bundle, read as bytes.
    readBundled: (path: string) => fetchBundled(path),
    // Session 7: the audience window's inner size (permissions in `core:default`: get-all-windows,
    // inner-size, scale-factor). Label must equal `AUDIENCE_LABEL` in `src-tauri/core/src/windows.rs`.
    audienceViewport: async (): Promise<AudienceViewport | null> => {
      const audience = await Window.getByLabel(AUDIENCE_WINDOW_LABEL);
      if (!audience) return null;
      const [size, factor] = await Promise.all([audience.innerSize(), audience.scaleFactor()]);
      const logical = size.toLogical(factor);
      return { width: logical.width, height: logical.height };
    },
    // Session 7: `src-tauri/src/open_external.rs`, host window only; https links only.
    openExternal: (url: string) => invoke<void>("open_external", { url }),
    // Session 8: `src-tauri/src/sunnah.rs`, host window only. The surface itself gets no IPC.
    sunnahOpen: ({ url, bounds, script, allowedHosts, visible }: SunnahSurfaceSpec) =>
      invoke<void>("sunnah_open", { url, ...bounds, script, allowedHosts, visible }),
    sunnahSetBounds: ({ x, y, width, height }: SurfaceBounds) => invoke<void>("sunnah_set_bounds", { x, y, width, height }),
    sunnahSetVisible: (visible: boolean) => invoke<void>("sunnah_set_visible", { visible }),
    sunnahSetScript: (script: string) => invoke<void>("sunnah_set_script", { script }),
    sunnahClose: () => invoke<void>("sunnah_close"),
    onSunnahEvent: (listener: (event: SunnahEvent) => void) => listen<SunnahEvent>(SUNNAH_EVENT, (e) => listener(e.payload)),
    // Session 8: `src-tauri/src/screenshot.rs`, host window only. The PNG goes as a raw IPC body.
    captureWindow,
    clipboardWritePng: (png: Uint8Array) => invoke<void>("clipboard_write_png", png),
    // Session 9: `src-tauri/src/lifecycle.rs`, host window only. Install progress comes over a channel.
    updateInfo: () => invoke<UpdateInfo>("update_info"),
    updateFeed: () => invoke<string>("update_feed"),
    updateInstall: (onProgress: (progress: UpdateProgress) => void) => {
      const channel = new Channel<UpdateProgress>();
      channel.onmessage = onProgress;
      return invoke<void>("update_install", { onProgress: channel });
    },
    onQuitRequested: (listener: () => void) => listen<null>(QUIT_REQUESTED_EVENT, () => listener()),
    onAudienceWheel: (listener: (intent: WheelIntent) => void) => listen<WheelIntent>(AUDIENCE_WHEEL_EVENT, (e) => listener(e.payload)),
    appQuit: () => invoke<void>("app_quit"),
    // Session 17: the PDFs packed with the app, from the installer's resources (`src-tauri/src/bundled_pdf.rs`).
    readPackagedPdf: async (source: PackagedPdfSource) => new Uint8Array(await invoke<ArrayBuffer>("bundled_pdf_read", { source })),
    // Session 20: qasidahs added in the app, in the slide PDF store (`src-tauri/src/pdf_store.rs`).
    qasidahPdfAdd: (bytes: Uint8Array, taken: string[]) => invoke<PdfSaved>("qasidah_pdf_add", bytes, { headers: { "x-qasidah-taken": taken.join(",") } }),
    qasidahPdfRemove: (file: string) => invoke<void>("qasidah_pdf_remove", { file }),
    // Session 26: tablet displays (`src-tauri/src/remote.rs`), host window only.
    remoteApply: ({ enabled, port, name }: RemoteSettings) => invoke<RemoteStatus>("remote_apply", { enabled, port, name }),
    remoteStatus: () => invoke<RemoteStatus>("remote_status"),
    onRemoteStatus: (listener: (status: RemoteStatus) => void) => listen<RemoteStatus>(REMOTE_STATUS_EVENT, (e) => listener(e.payload)),
  });
}
