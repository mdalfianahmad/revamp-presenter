# Spikes (session 1)

Results of the six items the brief left unverified (US-005). Spike code is throwaway and lives in `spikes/**`; it is not part of the app bundle or the Cargo workspace, and nothing in `src/**` imports it. Run on 3 December 2026 in the Linux cloud sandbox (see `NOTES.md`, "Sandbox facts"), with Tauri 2.13.0 and Playwright 1.65.2. Anything that needs a Mac, a Windows laptop, a second display or the installed app is listed under "Remains [manual]" and has a script below where one is required.

## Spike (a): revamp.sg `?format=json` versus HTML parse

**What was tried:** `GET https://www.revamp.sg/doa-before-studying?format=json` and the same URL without the query, from outside any webview (`spikes/a-revamp-fetch/fetch.sh`: curl, user agent `RevampPresenter-spike/0.1`, no cookies), standing in for the Rust side that will fetch pages (session 5, `src-tauri/src/fetch.rs`). Inspected both bodies and the response headers.
**Result:** JSON: HTTP 200, `content-type: application/json;charset=utf-8`, 62,105 bytes. HTML: HTTP 200, `content-type: text/html;charset=utf-8`, 469,178 bytes. The JSON has top-level keys `mainContent`, `website`, `websiteSettings`, `collection`, and others; `mainContent` is the page body as an HTML string (33,825 characters) holding the title, the Arabic and English text, and 9 distinct `images.squarespace-cdn.com` image URLs of the slide gallery; `collection.title` is "Doa before studying". The full HTML page carries the same content plus site chrome (14 distinct CDN images, a Google Fonts link). Neither response sends `Access-Control-Allow-Origin`, so a fetch from the webview would be blocked by CORS: pages must be fetched natively, as the brief says.
**Decision:** Fetch `?format=json` first and extract from `mainContent` (sanitised, US-014); fall back to fetching the HTML page and parsing it when the JSON request fails or has no `mainContent`. Fixtures saved: `tests/fixtures/revamp/doa-before-studying.format-json.json` (sha256 `dc75a68c10919c3532220d70c370812b56a71178954c1f0d7d0309d112c46ab0`) and `tests/fixtures/revamp/doa-before-studying.html` (sha256 `e29546736d3b9a1c2679e97ae81b81729f8e0b36940ac2052c218a0b2603b291`).
**Remains [manual]:** Nothing for the mechanism. Session 5 re-checks the Rust client gets the same status and content type (a different user agent could be treated differently by Squarespace).
**Conflicts with brief:** none. The brief says JSON is tried first if the spike proves it; it does.

## Spike (b): embedded sunnah.com surface

**What was tried:** `spikes/b-sunnah-surface`: a Tauri 2.13 app that builds the host window the way the app does (a `WebviewWindow`), then (1) adds a child webview over the Sunnah view area with `Window::add_child(WebviewBuilder::new(..).initialization_script(css_injector), position, size)` and (2) creates the fallback: a second undecorated, always-on-top `WebviewWindow` with `.parent(&host)` and `.skip_taskbar(true)`. Both load `https://sunnah.com/` with a script that inserts a `<style>` element before page scripts run. Ran under Xvfb on Linux (WebKitGTK). Separately, `curl https://sunnah.com` from the sandbox gets HTTP 403 with a Cloudflare challenge (`cf-mitigated: challenge`).
**Result:** Both mechanisms build and run on Linux. Output: `candidate child webview: OK label=sunnah bounds=Ok(Rect { position: Logical(LogicalPosition { x: 92.0, y: 72.0 }), size: Logical(LogicalSize { width: 1188.0, height: 728.0 }) })`, `host window webviews: 2`, `fallback owned window: OK label=sunnah-fallback`, `candidate hide(): Ok("OK")`. `add_child` exists only with the `unstable` cargo feature (`#[cfg(any(test, all(desktop, feature = "unstable")))]` in tauri 2.13.0 `src/window/mod.rs`). `WebviewWindowBuilder::owner` exists only on Windows; `parent` is the cross-platform call (owner window on Windows, `addChildWindow` on macOS, transient on Linux). Tauri has no CSS injection call; CSS goes in through `initialization_script`, which runs before the page's own scripts on every navigation. Whether sunnah.com shows its Cloudflare challenge to an embedded WKWebView or WebView2 could not be seen here.
**Chosen mechanism:** a child webview added to the host window with `Window::add_child`, positioned and sized over the Sunnah view area, CSS injected with `WebviewBuilder::initialization_script` built from config `sunnah.hideSelectors[]`, hidden with `Webview::hide()` for the screenshot flow (PRD 8.4).
**Fallback:** a separate small always-on-top window with no decorations, created with `WebviewWindowBuilder::parent(&host)` (owned by the host: stays above it, closes and minimises with it), kept over the Sunnah view area by following the host window's move and resize events. Same injected script.
**Feature flags:** `tauri/unstable` on the app's `tauri` dependency for the chosen mechanism; the fallback needs none. Session 8 adds the flag and its contract test (US-004-AC6).
**Remains [manual]:** Real sunnah.com in the child webview on macOS and Windows (does the Cloudflare challenge appear, do the selectors hide the chrome, US-037-AC7); the child webview staying aligned when the host window is resized. Script below.
**Conflicts with brief:** none. The brief asks for a separate web surface in the host window with injected CSS; the chosen mechanism is that.

### Manual test script, macOS

1. Install Rust (https://rustup.rs) and Xcode command line tools if not already there.
2. In Terminal: `cd revamp-presenter/spikes/b-sunnah-surface`.
3. Run `cargo run`. Two windows open: "spike host" and an undecorated window.
4. Check: inside "spike host" a sunnah.com page fills everything except a 92 px strip on the left and a 72 px strip on top. Pass or fail.
5. Check: sunnah.com shows its normal page, not a "Just a moment..." challenge. Pass or fail.
6. Check: the site header, footer and navigation bar are not visible in either surface (injected CSS). Pass or fail.
7. Check: the undecorated window stays above "spike host" when you click "spike host". Pass or fail.
8. The spike closes itself after 3 seconds; repeat step 3 to look again. Record results in `docs/MANUAL-CHECKS.md` (US-005-AC6).

### Manual test script, Windows

1. Install Rust (https://rustup.rs) with the MSVC build tools; WebView2 is part of Windows 10/11.
2. In PowerShell: `cd revamp-presenter\spikes\b-sunnah-surface`.
3. Run `cargo run`. Two windows open: "spike host" and an undecorated window.
4. Check: inside "spike host" a sunnah.com page fills everything except a 92 px strip on the left and a 72 px strip on top. Pass or fail.
5. Check: sunnah.com shows its normal page, not a "Just a moment..." challenge. Pass or fail.
6. Check: the site header, footer and navigation bar are not visible in either surface. Pass or fail.
7. Check: the undecorated window stays above "spike host" and has no taskbar button. Pass or fail.
8. Record results in `docs/MANUAL-CHECKS.md`.

## Spike (c): capturing the app's own window

**What was tried:** `spikes/c-window-capture`: a Tauri window (page colour `#7A1416`) with a white child webview in its top-right corner, then `xcap::Window::all()` (xcap 0.9.11), keep the window whose process id is ours and whose title matches, `capture_image()`. Ran on Linux X11 under Xvfb with a window manager (openbox; xcap needs the EWMH window list, which bare Xvfb lacks).
**Result:** `own windows found by pid+title: 1`, `capture_image: OK 800x500`, `pixel app page (40,40) = [122, 20, 22, 255]` (the page colour), `pixel child webview (top right) = [255, 255, 255, 255]` (the child webview). An OS-level window capture includes the child webview, which a page-level capture (canvas, `html2canvas`) cannot. On Linux it needed `libpipewire-0.3-dev`, `libxcb1-dev`, `libxrandr-dev`, `libdbus-1-dev`, `libegl-dev`, `libgbm-dev`, `libclang-dev` to build. On macOS xcap uses CoreGraphics / ScreenCaptureKit, which needs the Screen Recording permission (PRD 8.4); on Windows it uses Windows Graphics Capture or GDI.
**Decision:** Capture with `xcap` (window found by own process id plus title), then crop in pure Rust (`core`, unit-tested) to the selected area. Fallback if xcap fails on a target: capture the Sunnah webview alone with the native webview snapshot (WKWebView `takeSnapshot`, WebView2 `CapturePreview`), which covers the hadith case but not the whole window. Session 8 adds `xcap` with its contract test (US-004-AC6).
**Remains [manual]:** Real capture on macOS (permission prompt, sharpness on Retina, whether a restart is needed after granting) and on Windows (DPI scaling), US-039-AC8. Script below.
**Conflicts with brief:** none.

### Manual test script, macOS

1. In Terminal: `cd revamp-presenter/spikes/c-window-capture`.
2. Run `cargo run`. A window "spike-c capture target" opens (dark red with a white box top right).
3. If macOS asks for Screen Recording permission, grant it in System Settings, Privacy and Security, then run `cargo run` again. Note whether a restart of Terminal was needed.
4. Check the printed lines: `own windows found by pid+title: 1`. Pass or fail.
5. Check: `capture_image: OK WxH` where W x H is the window size times the display scale (for example 1600x1000 on Retina). Pass or fail.
6. Check: `pixel app page` is close to `[122, 20, 22, 255]` and `pixel child webview` is `[255, 255, 255, 255]`. Pass or fail.
7. Open `capture.png` in Preview: the image is sharp and shows the whole window including the white box. Pass or fail.
8. Delete `capture.png`. Record results in `docs/MANUAL-CHECKS.md` (US-005-AC6).

### Manual test script, Windows

1. In PowerShell: `cd revamp-presenter\spikes\c-window-capture`.
2. Run `cargo run`. A window "spike-c capture target" opens.
3. Check the printed lines: `own windows found by pid+title: 1`. Pass or fail.
4. Check: `capture_image: OK WxH` matches the window size times the display scale (125 % gives 1000x625). Pass or fail.
5. Check: `pixel app page` is close to `[122, 20, 22, 255]` and `pixel child webview` is `[255, 255, 255, 255]`. Pass or fail.
6. Open `capture.png`: sharp, whole window, white box present. Pass or fail.
7. Repeat steps 2 to 6 with display scaling set to 150 % in Settings, Display. Pass or fail.
8. Delete `capture.png`. Record results in `docs/MANUAL-CHECKS.md`.

## Spike (d): fullscreen on a chosen monitor

**What was tried:** `spikes/d-fullscreen-monitor`: list monitors with `available_monitors()`, pick the one named in `SPIKE_MONITOR` (stand-in for config `display.target`) or else the first that is not the primary, create the audience window hidden and undecorated, move it to that monitor's position, then `set_fullscreen_on_monitor(position)` on Windows and Linux or `set_simple_fullscreen(true)` on macOS, then show it. Ran on Linux under Xvfb with openbox (one virtual monitor).
**Result:** `monitor name=Some("screen") position=PhysicalPosition { x: 0, y: 0 } size=PhysicalSize { width: 1280, height: 1024 } scale=1`, then `audience fullscreen=Ok(true) outer_position=Ok(PhysicalPosition { x: 0, y: 0 }) outer_size=Ok(PhysicalSize { width: 1280, height: 1024 }) monitor=Ok(Some(Some("screen")))`. Monitors carry a name, position, size and scale factor, enough for the placement function (session 4) to choose by name. `set_fullscreen_on_monitor` and `set_simple_fullscreen` both exist in tauri 2.13.0 (`src/window/mod.rs`); `set_simple_fullscreen` is macOS-only and falls back to `set_fullscreen` elsewhere. No second monitor exists here, so moving to a second display is unproven.
**Decision:** Create the audience window hidden and undecorated, place it on the chosen monitor, then Windows: `set_fullscreen_on_monitor`; macOS: `set_simple_fullscreen(true)` (no new Space, hides the menu bar and dock on that display); then show. Display polling and the choice of monitor stay in pure code (session 4).
**Remains [manual]:** Real second display on macOS and on Windows (US-034-AC5, US-034-AC6). Script below.
**Conflicts with brief:** none.

### Manual test script, macOS

1. Connect a second display, arranged as an extended desktop (not mirrored).
2. In Terminal: `cd revamp-presenter/spikes/d-fullscreen-monitor`.
3. Run `cargo run`. Note the `monitor name=...` lines and the `target monitor` line.
4. Check: the target monitor is the external display. Pass or fail.
5. Check: during the 2 seconds it is open, the external display is entirely the window's page: no title bar, no menu bar, no dock. Pass or fail.
6. Check: the laptop screen is unchanged and no new Space was created (swipe with three fingers). Pass or fail.
7. Check: the printed `audience fullscreen=Ok(true)` and `outer_size` equal the external display size. Pass or fail.
8. Run `SPIKE_MONITOR="<laptop display name from step 3>" cargo run`. Check it now fills the laptop screen. Pass or fail.
9. Record results in `docs/MANUAL-CHECKS.md` (US-005-AC6).

### Manual test script, Windows

1. Connect a second display; press Windows+P and choose Extend.
2. In PowerShell: `cd revamp-presenter\spikes\d-fullscreen-monitor`.
3. Run `cargo run`. Note the `monitor name=...` lines and the `target monitor` line.
4. Check: the target monitor is the external display. Pass or fail.
5. Check: the external display is entirely the window's page: no title bar, no taskbar. Pass or fail.
6. Check: the laptop screen is unchanged. Pass or fail.
7. Check: the printed `outer_size` equals the external display's resolution. Pass or fail.
8. Run `$env:SPIKE_MONITOR="<laptop display name>"; cargo run`. Check it fills the laptop screen. Pass or fail.
9. Record results in `docs/MANUAL-CHECKS.md`.

## Spike (e): pdf.js on both engines

**What was tried:** `pdfjs-dist` 6.5.438, legacy build (`pdfjs-dist/legacy/build/pdf.mjs` with `pdf.worker.min.mjs` loaded by URL), bundled by the app's own Vite config into a production build (`tests/contract/pages/pdf.ts`), rendering page 1 of `tests/fixtures/contract/one-page.pdf` to a canvas in headless Chromium and WebKit with all network blocked. This is the US-004-AC4 contract test, `tests/contract/us-004-pdf.spec.ts`.
**Result:** Renders in both engines: status `rendered`, canvas 612x792 with more than 5 % of pixels inked, no console errors. With the worker file deleted from the build it fails in both (`Setting up fake worker failed`), so the worker must ship as a separate file next to the bundle. The legacy build still exists in pdf.js 6.
**Decision:** Use the `pdfjs-dist` legacy build with the worker emitted by Vite (`?url` import). Session 5 builds its loader the same way and keeps the contract test green.
**Remains [manual]:** A real REMIND PDF in the built macOS app and the installed Windows app (US-017-AC6).
**Conflicts with brief:** none.

## Spike (f): updater configuration and feed format

**What was tried:** Read the current Tauri 2 updater documentation (https://v2.tauri.app/plugin/updater/, fetched 3 December 2026) and the Windows installer page (https://v2.tauri.app/distribute/windows-installer/), checked the NSIS keys against the config schema shipped with the installed CLI (`node_modules/@tauri-apps/cli/config.schema.json`, CLI 2.13.0), and ran `npx tauri build --debug --bundles deb` with `bundle.createUpdaterArtifacts: true` and a placeholder (non-key) `plugins.updater.pubkey`, with no private key in the environment. No key pair was generated.
**Result:**
- Plugin: Rust crate `tauri-plugin-updater` (added for desktop targets only: `cargo add tauri-plugin-updater --target 'cfg(any(target_os = "macos", windows, target_os = "linux"))'`), JS package `@tauri-apps/plugin-updater`, permission `updater:default` (allow check, download, install, download-and-install). Needs Rust 1.94 or later.
- Config keys: `bundle.createUpdaterArtifacts` (`true`; `"v1Compatible"` only for apps migrating from Tauri 1), `plugins.updater.pubkey` (the public key content, not a path), `plugins.updater.endpoints` (array of URLs; TLS enforced in production; next URL tried only on a non-2XX status), `plugins.updater.windows.installMode` (`"passive"` default, `"basicUi"`, `"quiet"`), `plugins.updater.dangerousInsecureTransportProtocol` (not used). Endpoint variables: `{{current_version}}`, `{{target}}`, `{{arch}}`. Our endpoint: `https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json`.
- Signing variables (names only): `TAURI_SIGNING_PRIVATE_KEY` (key content or path), optional `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. `.env` files are not read.
- Windows artefacts with `createUpdaterArtifacts: true`: `bundle/nsis/<name>-setup.exe` and `<name>-setup.exe.sig` (the installer itself is the update bundle).
- `latest.json` shape (static file): `{"version": "", "notes": "", "pub_date": "", "platforms": {"windows-x86_64": {"signature": "", "url": ""}}}`. Required: `version` (SemVer, leading `v` allowed), `platforms.<os>-<arch>.url`, `platforms.<os>-<arch>.signature` (the `.sig` file content, not a path). `pub_date` is RFC 3339 if present. Platform keys are `<os>-<arch>` with os `linux` | `darwin` | `windows`, arch `x86_64` | `aarch64` | `i686` | `armv7`. The whole file is validated before the version is compared, so every listed platform must be complete.
- NSIS (PRD 8.6, "exact option names confirmed in session 1"): per-user install is `bundle.windows.nsis.installMode: "currentUser"` (the default; installs under `%LOCALAPPDATA%` without administrator rights); embedding the WebView2 bootstrapper is `bundle.windows.webviewInstallMode: {"type": "embedBootstrapper"}` (about 1.8 MB, needs internet during install on machines without WebView2).
- Build without a private key: the bundle is produced, then the command fails: `Error A public key has been found, but no private key. Make sure to set TAURI_SIGNING_PRIVATE_KEY environment variable.` with exit code 1. In CI that fails the job before the installer is uploaded.
**Decision:** Keep `bundle.createUpdaterArtifacts` off in the committed `tauri.conf.json`. The release workflow (session 9) turns it on only when the `TAURI_SIGNING_PRIVATE_KEY` secret is present, by passing `--config '{"bundle":{"createUpdaterArtifacts":true}}'` to `tauri build`. So a build with no key still produces an unsigned-for-update installer, as PRD 8.6 requires. `pubkey` and `endpoints` can stay in the committed config.
**Remains [manual]:** A real update from 0.0.1 to 0.0.2 on Windows (US-046-AC5), and macOS reporting an available update without installing it. Script below. Creating the key pair and the secret is Alfian's step (`docs/RELEASE.md`, session 9).
**Conflicts with brief:** PRD 8.6 says a build with no updater key still produces an installer; with `createUpdaterArtifacts: true` in the config it fails instead. Recorded in `NOTES.md`, "Decisions for Alfian", as S1 · Spike (f).

### Manual test script, macOS

1. Prerequisite: session 9 merged; releases 0.0.1 and 0.0.2 exist on GitHub with `latest.json` attached.
2. Build version 0.0.1 locally (`docs/DEV-MAC.md`) and open it.
3. Check: within 10 seconds the host shows the one-line update banner naming 0.0.2. Pass or fail.
4. Check: the banner offers no install button on macOS, only the notice (in-app install is Windows only, PRD 8.9). Pass or fail.
5. Turn Wi-Fi off, restart the app. Check: no banner and no error dialog; Home works. Pass or fail.
6. Turn Wi-Fi on. In Settings, About, switch "check for updates when the app opens" off and restart. Check: no banner. Pass or fail.
7. Record results in `docs/MANUAL-CHECKS.md`.

### Manual test script, Windows

1. Prerequisite: session 9 merged; releases 0.0.1 and 0.0.2 exist on GitHub, each with the installer, its `.sig`, and `latest.json`.
2. Install 0.0.1 from its installer ("More info", "Run anyway" on SmartScreen).
3. Open the app, pick a REMIND PDF, set a bookmark in the Quran view, and change the idle screen in Settings.
4. Close and reopen. Check: the update banner names 0.0.2. Pass or fail.
5. Press Install in the banner. Check: a small progress window appears, then the app restarts by itself. Pass or fail.
6. Check: Settings, About shows 0.0.2. Pass or fail.
7. Check: the PDF, the bookmark and the idle screen from step 3 are unchanged. Pass or fail.
8. Edit nothing; close and reopen. Check: no banner (already current). Pass or fail.
9. Record results in `docs/MANUAL-CHECKS.md` (US-046-AC5).
