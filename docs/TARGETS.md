# Target environments and contracts

Owned by session 1, appended to by later sessions. Read with PRD section 8.5.

Rule (US-004-AC6): a session that adds a third-party runtime dependency, or starts using a browser or OS API, first adds a contract test for it that runs in both engines (WebKit and Chromium; Rust crates: `cargo test`), sees it fail, then adds a row here. `tests/repo/us-004-targets.test.ts` fails if any runtime dependency in `package.json` or a `Cargo.toml` `[dependencies]` section is missing from the table below, or if its contract test file does not exist or never names it.

## Baseline

Copied from PRD 8.5; `tests/repo/us-004-targets.test.ts` keeps the two equal (US-004-AC1).

| Target | Role | Minimum | Web runtime | Stand-in for headless tests |
|---|---|---|---|---|
| Windows | Release target | Windows 10 version 1809, 64-bit. Event laptop versions are unknown; Alfian records each one `[manual]` | WebView2 (Chromium), evergreen | Playwright Chromium |
| macOS | Development and first-pass test | Version on Alfian's Mac, recorded in the setup guide `[manual]` | WKWebView (WebKit) | Playwright WebKit |
| Linux | CI and build sessions only | Ubuntu runner | none shown to users | n/a |

Engine versions used by the headless stand-ins are pinned by `@playwright/test` in `package-lock.json` (Playwright 1.65.2 at session 1: Chromium 159.0.8154.6 and WebKit 27.2). Production build target: `es2021`, `chrome105`, `safari15` (`vite.config.ts`).

## How the contract suite runs

- `npm run build` builds the app bundle (`dist/`); `npm run build:contract` builds the fixture pages in `tests/contract/pages` with the app's own Vite config (`tests/contract/dist/`).
- `npx playwright test --reporter=dot` serves both with `vite preview` and runs `tests/contract/**` and `tests/browser/**` in the `chromium` and `webkit` projects.
- `tests/harness/fixtures.ts` blocks every request that is not to 127.0.0.1 and records console errors; tests assert both lists are empty.
- Each contract test was shown failing once by removing what it depends on (US-004-AC5). The red output is in `NOTES.md`, session 1. `tests/contract/us-004-can-fail.spec.ts` keeps that property tested.

## Runtime dependencies

| Dependency | Manifest | Why | Contract test |
|---|---|---|---|
| `react` | `package.json` | UI | `tests/contract/us-004-bundle.spec.ts` |
| `react-dom` | `package.json` | UI | `tests/contract/us-004-bundle.spec.ts` |
| `@tauri-apps/api` | `package.json` | Bridge to Tauri, imported only in `src/platform/` | `tests/contract/us-004-bundle.spec.ts` |
| `pdfjs-dist` | `package.json` | PDF slides (legacy build, PRD 8.5) | `tests/contract/us-004-pdf.spec.ts` |
| `@fontsource/scheherazade-new` | `package.json` | Bundled Arabic font | `tests/contract/us-004-fonts.spec.ts` |
| `@fontsource/dm-sans` | `package.json` | Bundled UI font | `tests/contract/us-004-fonts.spec.ts` |
| `@fontsource/cormorant-garamond` | `package.json` | Bundled display font | `tests/contract/us-004-fonts.spec.ts` |
| `tauri` | `src-tauri/Cargo.toml` | App shell, windows, IPC | `src-tauri/tests/us_001_real_window.rs`, `src-tauri/tests/us_001_presenting_channel.rs` |
| `serde_json` | `src-tauri/Cargo.toml` | IPC payloads | `src-tauri/tests/us_001_presenting_channel.rs` |
| `serde_json` | `src-tauri/core/Cargo.toml` | Reads `configVersion` and checks that `config.json` is a JSON object (`core::config_store`; its contract test is the `mod tests` at the end of that file) | `src-tauri/core/src/config_store.rs` |
| `core` | `src-tauri/Cargo.toml` | Our own pure crate (path dependency, not third-party) | `src-tauri/tests/us_001_windows.rs` |
| `dompurify` | `package.json` | The one sanitiser for fetched page HTML, `src/pages/sanitize.ts` (US-014, session 5) | `tests/contract/us-014-dompurify.spec.ts` |
| `ureq` | `src-tauri/Cargo.toml` | Native page fetch with a 15 s timeout, http and https only, `src-tauri/src/fetch.rs` (US-011, session 5); contract test in its `mod tests` against a local server | `src-tauri/src/fetch.rs` |
| `png` | `src-tauri/Cargo.toml` | Encodes the window capture and decodes the crop for the clipboard, `src-tauri/src/screenshot.rs` (US-039, session 8) | `src-tauri/src/screenshot.rs` |
| `arboard` | `src-tauri/Cargo.toml` | Puts the crop on the system clipboard as an image, `src-tauri/src/screenshot.rs` (US-039-AC4, session 8). Needs a display: `cargo test` runs under `xvfb-run` | `src-tauri/src/screenshot.rs`, `src-tauri/tests/us_039_capture.rs` |
| `webkit2gtk` | `src-tauri/Cargo.toml` (Linux only) | WebKitGTK snapshots of the host page and the Sunnah surface for the window capture on Linux, `src-tauri/src/screenshot.rs` (US-039-AC1, session 8; spike (c) fallback). Already in the build through `tauri`; named directly for its snapshot call | `src-tauri/tests/us_039_capture.rs` |
| `cairo-rs` | `src-tauri/Cargo.toml` (Linux only) | Reads the snapshot surfaces' pixels, `src-tauri/src/screenshot.rs` (session 8). Already in the build through `tauri` | `src-tauri/tests/us_039_capture.rs` |
| `xcap` | `src-tauri/Cargo.toml` (macOS and Windows only) | Captures the app's own window, `src-tauri/src/screenshot.rs` (US-039-AC1, session 8; SPIKES.md (c)). Not built on Linux CI (it needs PipeWire there). Type-checked for Windows in session 8; a real capture is `[manual]` (US-039-AC8) | `src-tauri/src/screenshot.rs` |
| `tauri-plugin-updater` | `src-tauri/Cargo.toml` | The in-app update (US-046, session 9): checks the feed, downloads the installer, verifies its minisign signature against the public key in `tauri.conf.json`, runs the NSIS installer in passive mode. Registered in `run()` only (`src-tauri/src/lib.rs`): it needs `plugins.updater` in the config, which the test contexts lack; `update_install` refuses when it is not registered. Contract test in its `mod tests`: a local server with the updater project's published test key and signature (good file, changed file, replayed version, server error, cut-off body). The real install is `[manual]` (US-046-AC5) | `src-tauri/src/lifecycle.rs` |
| `tauri-plugin-single-instance` | `src-tauri/Cargo.toml` | One running app (US-047, session 9): a second start hands its arguments to the first, which shows and focuses its host window, and exits during setup. D-Bus session bus on Linux, a named mutex and window message on Windows, a lock on macOS (inside the crate). Registered in `run()` only, so test processes never hand over to each other. The real second start is `[manual]`. The contract test runs two processes on a private bus from `dbus-run-session` (package `dbus`) | `src-tauri/tests/contract_single_instance.rs` |

`src-tauri/core/Cargo.toml` has one dependency, `serde_json` (listed above).

## Browser and OS APIs

| API | Used by | Contract test |
|---|---|---|
| `FontFaceSet` (`document.fonts`), `@font-face` with woff2 | Bundled fonts | `tests/contract/us-004-fonts.spec.ts` |
| Canvas 2D, module Web Worker | pdf.js | `tests/contract/us-004-pdf.spec.ts` |
| `structuredClone` | In-memory bridge (`src/platform/memory.ts`) | `tests/browser/us-001-shell.spec.ts` |
| Tauri IPC (`invoke`, `listen`), window creation | `src/platform/tauri.ts`, `src-tauri/src/lib.rs` | `src-tauri/tests/us_001_presenting_channel.rs`, `src-tauri/tests/us_001_real_window.rs` |
| OS file manager (`open`, `explorer`, `xdg-open` started as a child process) | `src-tauri/src/open_folder.rs`, "Open log folder"; starting it is `[manual]` on macOS and Windows (`docs/MANUAL-CHECKS.md`); contract test in its `mod tests` | `src-tauri/src/open_folder.rs` |
| `DOMParser` (`text/html`, inert document) | Audience text renderer, `src/audience/render/SafeHtml.tsx` (session 3) | `tests/contract/us-033-domparser.spec.ts` |
| `IntersectionObserver` (root: the thumbnail strip) | Lazy slide thumbnails, `src/slides/SlideViewer.tsx` (US-012-AC6, session 5) | `tests/contract/us-012-intersection-observer.spec.ts` |
| Content-Security-Policy (meta tag in `index.html` and `audience.html`, `app.security.csp` in `tauri.conf.json`) blocking inline and remote script | Both windows (US-014-AC2, session 5) | `tests/browser/us-014-csp.spec.ts` |
| `<input type="file" accept=".pdf,application/pdf">`, `File.arrayBuffer()` | Picking a slide PDF, `src/settings/cards/pdf/PdfCard.tsx` (US-016, session 5). The OS dialog's filter is `[manual]` (US-016-AC5) | `tests/browser/us-017-pdf.spec.ts` |
| Canvas `toDataURL("image/jpeg")` from a pdf.js page render (`getDocument({ data })`) | PDF page images for the stage, thumbnails and the `pdf` payload, `src/pdf/pdfjs.ts` (US-017, session 5) | `tests/browser/us-017-pdf.spec.ts` |
| App-data file store for slide PDFs (copy to `<slot>-<n>.pdf.tmp`, fsync, rename; raw IPC body in, `tauri::ipc::Response` bytes out) | `src-tauri/core/src/pdf_store.rs`, commands in `src-tauri/src/pdf_store.rs`, bridge `pdfSave` and `pdfRead` (US-016-AC2, session 5) | `src-tauri/core/src/pdf_store.rs` |
| Tauri window minimum size (`getCurrentWindow().setMinSize`, permission `core:window:allow-set-min-size`, host window only) | `src/platform/tauri.ts` `setMinWindowSize`, called by `src/presenting/PresentingProvider.tsx` (US-049-AC4, session 3). The permission name is validated by `tauri-build` at `cargo check`; the window enforcing the size is checked on the real runtime under Xvfb | `tests/unit/us-049-min-size.test.tsx`, `src-tauri/tests/us_049_min_window_size.rs` |
| Tauri monitor list (`available_monitors`, `primary_monitor`, `current_monitor`) | `src-tauri/src/windows.rs` `monitors_list`, through the bridge `listMonitors` (US-034, US-036-AC1, US-040-AC1). Windows and macOS with a real second display is `[manual]` (`docs/MANUAL-CHECKS.md`) | `src-tauri/tests/us_036_audience_window.rs`, `src-tauri/src/windows.rs` |
| Tauri audience window placement (`set_fullscreen_on_monitor` on Windows and Linux, `set_simple_fullscreen` on macOS; `set_decorations`, `set_position`, `set_size`, `destroy` versus `close`; `on_window_event` `CloseRequested`) | `src-tauri/src/windows.rs` `audience_apply`, through the bridge `audienceApply` and `onAudienceClosedByUser` (US-034-AC4, US-035, US-036). That a window really fills a second display is `[manual]` (US-034-AC5, AC6): Xvfb here has one monitor and no window manager, so the test observes the number of windows, frame, title, size and which close events the host receives, not fullscreen itself | `src-tauri/tests/us_036_audience_window.rs` |
| App-data offline cache (pages `pages/<sha256 of URL>.json`, images `images/<sha256 of URL without query>.img`, `state.json`; every write to `<name>.tmp`, fsync, rename; image bytes fetched and stored natively, read back as a raw `tauri::ipc::Response`) | `src-tauri/core/src/cache.rs`, commands in `src-tauri/src/cache.rs`, bridge `cachePageGet`, `cachePagePut`, `cacheImageGet`, `cacheImageFetch`, `cacheStats`, `cacheStateGet`, `cacheStatePut` (US-042, US-043, session 6). No new dependency: the image fetch reuses `ureq` (contract test in `src-tauri/src/fetch.rs`; its use for images is tested against a local server in `src-tauri/src/cache.rs`) | `src-tauri/core/src/cache.rs`, `src-tauri/src/cache.rs` |
| `Blob`, `URL.createObjectURL` and `<img src="blob:…">` under the page's Content-Security-Policy (`img-src … blob:`) | Slide images shown from the offline cache, `src/offline/images.ts` (US-043-AC5, session 6) | `tests/browser/us-043-cache.spec.ts` |
| `<img src="data:image/…;base64,…">` (PNG, JPEG, WebP) under the page's Content-Security-Policy (`img-src … data:`); the base64 text is made by plain code (`bytesToDataUrl`), no `btoa` or `FileReader` | Cached slide images sent to the audience window inside presenting state (`src/offline/images.ts` `audienceSources`, drawn by `src/audience/render/AudienceRenderer.tsx`; US-043-AC5 on the audience window, session 11). Blob URLs belong to the host window, so the audience cannot use them | `tests/contract/us-043-data-image.spec.ts`, `tests/browser/us-043-audience-cache.spec.ts` |
| Same-origin `fetch` of a file in the web bundle, `Response.arrayBuffer`, strict `TextDecoder("utf-8", { fatal: true, ignoreBOM: true })` | Bundled Quran data read as exact bytes, bridge `readBundled` in `src/platform/bundled.ts`, decoded in `src/quran/loader.ts` (US-019, session 7). A missing file is not reliably a non-ok answer (a static server with an app fallback answers 200), so the loader's checks reject it | `tests/contract/us-019-bundled-fetch.spec.ts` |
| `FontFaceSet.load` and `check`, `getBoundingClientRect` of blocks in a hidden fixed column | Quran paging measures verse blocks at the audience size once the bundled fonts are loaded, `src/quran/measure.ts` (US-025, session 7) | `tests/browser/us-025-paging.spec.ts`, `tests/contract/us-004-fonts.spec.ts` |
| Tauri window lookup and size (`Window.getByLabel`, `innerSize`, `scaleFactor`; permissions in `core:default`) | Bridge `audienceViewport` in `src/platform/tauri.ts`: the host paginates at the audience window's logical size (US-025, session 7); falls back to the 1280x720 reference when there is no audience window. No new dependency (`@tauri-apps/api` is already listed); the permission names are validated by `tauri-build` at `cargo check`. The real window's size reaching the host is pending a real-window run (see NOTES.md, session 7) | `src-tauri/build.rs`, `tests/unit/us-025-live.test.tsx` |
| OS browser opener (`open`, `explorer`, `xdg-open` started as a child process with the link as one argument; https links only) | `src-tauri/src/open_external.rs`, bridge `openExternal`, the Tanzil credit link (US-027-AC1, session 7); contract test in its `mod tests` starts a stand-in opener | `src-tauri/src/open_external.rs` |
| `tauri` feature `unstable`: `Window::add_child` (a child webview inside the host window), `Webview::set_bounds`, `hide`, `show`, `close`; `WebviewBuilder::initialization_script`, `on_navigation`, `on_page_load`; fallback `WebviewWindowBuilder::parent` | The Sunnah surface, `src-tauri/src/sunnah.rs`, bridge `sunnahOpen`, `sunnahSetBounds`, `sunnahSetVisible`, `sunnahSetScript`, `sunnahClose`, `onSunnahEvent` (US-037, US-014-AC5, session 8; SPIKES.md (b)). Real WebKitGTK under Xvfb; WKWebView and WebView2 with real sunnah.com are `[manual]` (US-037-AC7) | `src-tauri/tests/us_037_sunnah_surface.rs` |
| `ResizeObserver` on the Sunnah view area | The surface follows the view area when the layout changes, `src/sunnah/SunnahView.tsx` (US-037-AC1, session 8) | `tests/contract/us-037-resize-observer.spec.ts` |
| `CSSStyleSheet.insertRule` into a `<style>` element, one rule per configured selector (an invalid selector throws and is skipped alone) | The hide stylesheet evaluated in the Sunnah surface, `src/sunnah/stylesheet.ts` (US-037-AC2, AC6, session 8) | `tests/browser/us-037-hide.spec.ts` |
| `createImageBitmap` of a PNG `Blob`, canvas `drawImage` of a source rectangle with smoothing off, `HTMLCanvasElement.toBlob` and `toDataURL("image/png")`, `URL.createObjectURL` and `<img src="blob:…">` (CSP `img-src blob:`) | The screenshot's frozen image and crop, `src/screenshot/image.ts` (US-039-AC1, AC3, AC4, session 8) | `tests/contract/us-039-canvas-crop.spec.ts`, `tests/browser/us-039-screenshot.spec.ts` |
| Window capture: WebKitGTK `webkit_web_view_get_snapshot` (Linux), `xcap` window capture (macOS, Windows; Screen Recording permission on macOS); any capture failure is `SHOT-CAPTURE`, with no fallback (US-039-AC7); raw IPC body out (`tauri::ipc::Response`) and in (`clipboard_write_png`) | `src-tauri/src/screenshot.rs`, bridge `captureWindow` and `clipboardWritePng` (US-039, session 8). Linux is tested under Xvfb; macOS and Windows are `[manual]` (US-039-AC8) | `src-tauri/tests/us_039_capture.rs` |
| Tauri window close handling (`WindowEvent::CloseRequested` with `prevent_close`, `WebviewWindow::close` versus `destroy`, `AppHandle::exit`, `is_decorated`), an app event to the host page (`emit_to`), the run loop's `RunEvent::ExitRequested` | `src-tauri/src/lifecycle.rs` (`plugin`, `quit`, `app_quit`) and the fullscreen audience window's close refusal in `src-tauri/src/windows.rs` (US-047-AC1, AC2, AC4, AC6, session 9); bridge `onQuitRequested`, `appQuit` | `src-tauri/tests/us_047_quit.rs` |
| Update feed fetched natively (the `ureq` page fetch with a 10 s limit, `UPDATE-*` codes) and read as text; install progress over a `tauri::ipc::Channel` | `src-tauri/src/lifecycle.rs` `update_feed`, `update_install`; bridge `updateInfo`, `updateFeed`, `updateInstall` (US-045, US-046, session 9) | `src-tauri/src/lifecycle.rs` |
