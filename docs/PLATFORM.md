# Platform-specific code

CLAUDE.md: OS-specific code (anything under `#[cfg(target_os = ...)]`, `#[cfg(windows)]`, or that only works on one OS) lives only in the files listed here. A session that needs a new one adds a row in the same change. Owned by session 1, appended to by later sessions.

| File | Platforms | What is OS-specific | Added by |
|---|---|---|---|
| `src-tauri/src/main.rs` | Windows | `windows_subsystem = "windows"` in release builds (no console window) | Session 1 (generator) |
| `src/platform/tauri.ts` | all (Tauri only) | The only TypeScript module that imports `@tauri-apps/*` | Session 1 |
| `src-tauri/src/windows.rs` | macOS, Windows | Audience window placement; macOS `set_simple_fullscreen`, Windows and Linux `set_fullscreen_on_monitor`, chosen with `#[cfg(target_os = "macos")]` (SPIKES.md (d)). macOS also moves and sizes the window in points from the target monitor's own scale (`presenter_core::windows::monitor_points`, US-034-AC5 fix of 10 December 2026). Also lists monitors (all platforms) | Session 4 |
| `src-tauri/src/sunnah.rs` | all | Child webview for sunnah.com, `tauri/unstable` (SPIKES.md (b)); fallback owned window (`parent`: owner window on Windows, child window on macOS, transient on Linux). No `#[cfg(target_os)]` of its own | Session 8 |
| `src-tauri/src/screenshot.rs` | macOS, Windows, Linux | Own-window capture: `xcap` on macOS and Windows (macOS Screen Recording permission, SPIKES.md (c)); on Linux a composition of WebKitGTK snapshots of the host page and the Sunnah surface, the whole host window's content (`xcap` needs PipeWire on Linux). Any capture failure is `SHOT-CAPTURE` on every platform, with no fallback (US-039-AC7). Chosen with `#[cfg(target_os)]` on its two `capture` modules; the clipboard (`arboard`) is the same everywhere | Session 8 |
| `src-tauri/src/open_folder.rs` | macOS, Windows, Linux | Opens the log folder in the OS file manager: `open` (macOS), `explorer` (Windows), `xdg-open` (Linux), chosen with `#[cfg(target_os)]` | Session 2 |
| `src-tauri/src/open_external.rs` | macOS, Windows, Linux | Opens an https link in the system browser: `open` (macOS), `explorer` (Windows), `xdg-open` (Linux), chosen with `#[cfg(target_os)]` | Session 7 |
| `src-tauri/src/lifecycle.rs` | Windows | Updates install in the app on Windows only (PRD 8.6, US-046-AC7): `can_install` is `cfg!(windows)`; on macOS the banner only reports the new version. The update check, quit handling and single-instance guard are the same everywhere | Session 9 |

Pure logic stays in `src-tauri/core/` and has no OS-specific code.

## Linux (CI and build sessions only)

The Tauri crate needs these system packages to build and test on Ubuntu: `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev libxdo-dev`, plus `xvfb` for the real-runtime window test. Session 8's `src-tauri/tests/us_039_capture.rs` and the `arboard` clipboard test need a display (`xvfb-run`, already used by CI) and no extra packages. The spikes in `spikes/c-window-capture` additionally need `libpipewire-0.3-dev libxcb1-dev libxrandr-dev libdbus-1-dev libegl-dev libgbm-dev libclang-dev` and a window manager under Xvfb (`openbox`).

Session 7 follow-up: `src-tauri/tests/us_027_system_browser.rs` needs `xdg-open` and `xdg-mime` (package `xdg-utils`, present on the Ubuntu CI runner; installed by hand in the cloud sandbox with `apt-get install -y --no-install-recommends xdg-utils`). Without them the test fails; it never skips.
