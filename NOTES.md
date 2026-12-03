# Handoff notes

Read this file at the start of a session. Append at the end. Names of variables only, never values.

## Decisions for Alfian
Forks a session decided without asking (PRD 9.5). One line each: session, decision, why, how to reverse.

- S1 · Spike (f) · Updater artefacts without a key: with `bundle.createUpdaterArtifacts: true` and no `TAURI_SIGNING_PRIVATE_KEY`, `tauri build` makes the installer and then exits 1 (checked by running it), which contradicts PRD 8.6 "a build with no updater key still produces an installer". Chosen (closest to the PRD): keep `createUpdaterArtifacts` off in the committed config; session 9's release job turns it on with `--config` only when the secret exists. Reverse: set it true in `tauri.conf.json` once the secret always exists.
- S1 · Branch: worked on `claude/hopeful-mendel-gs0pfp`, the branch this cloud session was created on, not `session/1-foundation-spikes` named in `prompts/S1-foundation-spikes.md` (the pasted prompt names no branch). Base equals main a97cb20. Reverse: rename the branch before merge.
- S1 · CI trigger shape: `test.yml` runs on pushes to `main` and on pull requests (both with the docs-only `paths-ignore`), not on pushes to every branch, so a PR push starts one run, not two (PRD 8.7, "about 8 minutes" per PR). Reverse: add `branches: ["**"]` under `push`.
- S1 · Docs-only pushes to an open PR: GitHub evaluates `paths-ignore` for `pull_request` events against the whole PR diff, so a docs-only commit pushed to a PR that already changes code still re-runs `test.yml` (LANDING step 2 needs a green run on the PR). A docs-only push to `main`, a docs-only PR, and any push to a branch without a PR start nothing. Reverse: none needed; to skip even those reruns, the job would need its own diff check.
- S1 · Tag pushes: GitHub never evaluates path filters for tag pushes, so a `v*.*.*` tag on a docs-only commit still builds Windows. US-006-AC1 is read as applying to branch pushes; a release tag always builds (US-006-AC3). Reverse: none needed unless Alfian wants docs-only tags skipped (would need a job-level check).
- S1 · Contract fixture pages (pdf.js) are built from `tests/contract/pages` with the app's own Vite config into `tests/contract/dist/`, not added as a page of the app bundle, so no test page ships in the installer. US-004-AC2 and AC3 run on the real `dist/`. Reverse: add the page as a Vite input.
- S1 · The production bundle, opened outside Tauri (only Playwright does this), falls back to the in-memory bridge and exposes a read-only probe `window.__REVAMP_MEMORY__` (snapshot, mutation count). It cannot change state. Reverse: gate on a build flag.
- S2 · Seed URLs: only `doa-before-studying`, `doa-at-the-end-of-gatherings` and RECHARGE (`ad-diya-ul-lami`) are known from the PRD and design. The other 8 itinerary slugs in `src/config/seed.ts` (for example `/doa-after-surah-yasin`) are guesses on `https://www.revamp.sg`. Why: the PRD says only "seed URLs are on https://www.revamp.sg". Reverse: Settings, Resource links, fix each link (no rebuild), or edit the seed file.
- S2 · Config version history: the current `configVersion` is 2 and version 1 is a history session 2 made up so US-002-AC5 has a real step to test (v1 stored `quran.bookmark` as text "18:10"; v2 stores `{surah, ayah}`; v2 adds `display.fallbackWindow`, `pdf`, `sunnah`, `updates`). No released app ever wrote v1. Reverse: none needed; if Alfian wants a different history, change `src/config/migrate.ts` and `tests/fixtures/config/v1.json` together.
- S2 · Log retention: "keeps 5 files" is read as 5 files in total (active `revamp.log` plus `revamp.1.log` to `revamp.4.log`), each at most 1 MB (1,048,576 bytes). Reverse: `LOG_KEEP_FILES` in `src-tauri/core/src/log.rs`.
- S2 fix 2 · Log content: the log API takes metadata only. `ErrorDetail` (`src/log/errors.ts`) has no free-text field (url, status, cause, os, bytes, kind, version, index, node); a caught error goes through `detailFromError`, which keeps its code prefix, OS error number and UTF-8 byte length, never its message. `src/log/format.ts` re-checks each field at run time and leaves out any field without its expected shape, so content passed by mistake is dropped, not cut (replaces the earlier "cut to 200" guard; US-003-AC4 "never"). Cost: an OS error is logged as its number (`os=28`), not its text. Reverse: add a field to `ErrorDetail` with a shape check in `format.ts`.
- S2 · Rail Quran uses `quran.lastSurah` (1 to 114, else 1). That key is not in the PRD key list; session 7 should write it when a surah is opened. Reverse: none needed.
- S2 · `sunnah.hideSelectors` is seeded empty and `sunnah.allowedHosts` as `["sunnah.com"]`; session 8 owns the real values. Reverse: edit the seed.
- S2 · Hub tiles show the node number and a kind tag (Itinerary, Menu, Slides, Page, Quran, Your slides) but not the one-line descriptions in design/Main.dc.html: the resource tree has no description field. Reverse: add a `description` field to the node contract.
- S2 · Rail Present, Black and Screenshot are disabled buttons until session 3 and session 8 fill them with `registerSlot` (`src/app/shell/slots.tsx`). Reverse: none needed.
- S2 · Branch `session/2-config-navigation` (as `prompts/S2-config-navigation.md` names it), created from main e789e65.
- S2 · Commits: US-002 and US-003 are one commit (they share the bridge, the Tauri commands and the error catalogue); the Settings screen shell and Resources editor code were committed with the navigation commit, and the US-041 commit holds their tests. Reverse: none needed.
- Orchestrator · S2 file-scope ruling (recorded verbatim by the S2 follow-up): "The brief's shared extension point "src-tauri/src/lib.rs, src-tauri/tauri.conf.json, src-tauri/capabilities/** (register your commands and permissions only)" covers the files Tauri 2 mechanically needs for that registration: appending your command names to the list in src-tauri/build.rs (session 1's header comment declares it the append point) and the generated src-tauri/permissions/autogenerated/<your command>.toml files. Append and generate only; change nothing else in them. The shared extension point "src-tauri/Cargo.toml, Cargo.lock (your dependencies only)" covers src-tauri/core/Cargo.toml for your dependency lines only (SESSIONS.md lists `Cargo.toml` without a path). src-tauri/core/src/lib.rs: allowed only for `pub mod config_store;` and `pub mod log;` lines. Nothing else. src/styles/tokens.css: allowed by the brief's decided fork (add missing tokens there). Additions only. The four Rust test files are NOT covered. Move every test in them into `#[cfg(test)] mod tests` inside files you own (src-tauri/core/src/config_store.rs, src-tauri/core/src/log.rs, and your command files in src-tauri/src/, e.g. app_files.rs, open_folder.rs), keeping each test name and its `// US-0xx-ACn` comment. Delete the four files."
- S2 follow-up · Rust tests: the tests of `core/tests/us_002_config_store.rs`, `core/tests/us_003_log.rs`, `src-tauri/tests/us_002_app_files.rs` and `src-tauri/tests/us_003_open_folder.rs` now live in `mod tests` at the end of `core/src/config_store.rs`, `core/src/log.rs`, `src/app_files.rs` and `src/open_folder.rs` (names and `// US-0xx-ACn` comments unchanged). `open_folder` became a private module in `src-tauri/src/lib.rs` (nothing outside the crate uses it now). The blank line session 2 had added in `core/src/lib.rs` was removed, so only the two `pub mod` lines differ. Reverse: move them back to `tests/` if a later brief owns those folders.
- S2 follow-up · Resources editor with a config from a newer version: every field is read-only and "Restore default list" is disabled, under the read-only notice (before, the fields could be typed into and the store silently refused the save). Why: US-002-AC6 "starts read-only" and US-041-AC1 together; a field that accepts typing but never saves misleads. Reverse: drop `readOnly` in `src/settings/cards/resources/ResourcesCard.tsx`.
- S2 fix 3 · Seed scan (US-041-AC8): labels are found by parsing each script with the TypeScript compiler (already a dev dependency; test harness only) and checking string literals, template literal text, JSX text and JSX attribute strings. A label counts only as its own word (READ inside READY, READ-ONLY or CONFIG-READ, and REVAMP inside REVAMP.SG, are not flagged); comments and identifiers are not checked. Reverse: `containsLabel` / `shownTexts` in `tests/harness/seed-scan.ts`.
- S3 · Error code outside file scope: US-028-AC8 needs `DISPLAY-NONE`, and US-003-AC1's repo test only accepts codes in `src/log/errors.ts` (session 2's file, not in the session 3 brief's scope). One line was appended there (its header says "Other areas append their codes here"). Reported as gate item 11 FAIL. Reverse: an orchestrator ruling adding `src/log/errors.ts` (append only) to the shared extension points, or move the line.
- S3 · Second display: until session 4 reports displays with `setSecondDisplay` (`src/presenting/screen.ts`), a second display is assumed (the audience window is always created today). Send then refuses only when session 4 says there is none and `display.fallbackWindow` is off. Reverse: change the initial value in `screen.ts`.
- S3 · Published value: the host publishes `AudienceView` = presenting state + `idleScreen` (from config), because the audience page reads no config. Reverse: publish the state alone and let the audience read config.
- S3 · The host page reads the bridge's presenting state on load and adopts it (a reloaded host keeps presenting; also how the browser tests seed a live host). Reverse: drop the `restore` call in `PresentingProvider`.
- S3 · Payload details the PRD leaves open: slides `index` 0-based; pdf `page` 1-based plus `pages[]` (one image URL per page, rendered by the PDF view at Send, so the audience needs no pdf.js); quran `page` 0-based plus `pageCount`; image `png` must be a `data:image/png` URL. Reverse: `src/presenting/types.ts` and `validate.ts`.
- S3 · Text scroll steps are measured on the host preview's reference layout (1280x720, the same renderer). On a non-16:9 audience display a step is close to, not exactly, 25 % of its height. Reverse: have session 4 pass the real audience size to the preview reference.
- S3 · The audience text renderer builds elements from a fixed allowlist (text elements, `dir`, `lang`) with `DOMParser`; it never sets raw HTML. Links and images inside text are not shown on the audience. Reverse: widen `ALLOWED` in `src/audience/render/SafeHtml.tsx`.
- S3 · Status: "No display" shows whenever no audience window can exist, whatever the state; the dot is red exactly when `audience` is `live`. Reverse: `src/host/preview/StatusDot.tsx`.
- S3 · Control bar sits above the top bar (full width of the main column); the rail keeps the full height. Audience text column is 84 % of the width (design: 1080 of 1280). Idle plate is 34 % of the width.
- S3 · US-049: "Send to screen" and the text view do not exist yet, so the layout test uses a fixture host page (`tests/contract/pages/host-fixture.*`, built like the pdf.js contract page) that mounts the real shell plus one fixture view with the real `SendToScreen` and `HostTextColumn`. Session 5's text view must wrap its text in `HostTextColumn` (`src/presenting/HostTextColumn.tsx`) to keep US-049-AC3 true. Reverse: point the test at the real views once they exist.
- S3 · US-049-AC4 uses a bridge method (`setMinWindowSize`, permission `core:window:allow-set-min-size`) instead of `min_inner_size` in `src-tauri/src/lib.rs` / `core/src/windows.rs`, which are outside this session's scope. The OS enforcing it is not observed headless (reported under gate item 4). Reverse: add `min_inner_size` to the window spec in session 1's files.
- S3 · Branch `session/3-presenting-core` (as the prompt names it), created from main b8bf516.
- Orchestrator · A. `src/log/errors.ts` is the one module that owns error codes (CLAUDE.md: no literal outside the owning module). Any session may APPEND its own codes and their sentences there. Append only; change no existing entry. This makes the `DISPLAY-NONE` line in scope.
- Orchestrator · B. A real-window Rust test for a session's own criterion may be a NEW file `src-tauri/tests/us_<nnn>_<slug>.rs`, plus its `[[test]]` entry (with `harness = false` if it needs the GTK main thread, as in session 1's `us_001_real_window.rs`) appended to `src-tauri/Cargo.toml`. New files only; change no existing test file.
- S3 follow-up · US-049-AC4 minimum size stays where the app sets it today: the host page calls the bridge (`setMinWindowSize`, Tauri `set_min_size` over IPC) on start. Not moved into `lib.rs` / `core/src/windows.rs` (session 1's files, outside scope; the move would also need a second source for the 1024x600 numbers). The real-window test `src-tauri/tests/us_049_min_window_size.rs` exercises that exact path: a debug test build loads the configured `devUrl` (not the embedded bundle), so the test serves the production `dist/` at that URL with a few lines of std HTTP, waits for the host page to load, asks the window for 800x500 and reads back 1024x600 under Xvfb. It therefore needs `npm run build` before `cargo test` (CI already orders it so). Reverse: delete the test file and its `[[test]]` entry; or move the minimum to `min_inner_size` in the window spec and drop the bridge call.

## Sandbox facts
What the cloud sandbox could and could not do (browsers, Rust build, network). Session 1 fills this in.

Checked by session 1 on 3 December 2026 (Linux x86_64, 4 CPUs, 15 GB RAM, Node 22.23, npm 10.9, Rust 1.97, Python 3.13, gh 2.89).

- The environment setup script (`scripts/cloud-setup.sh`) had NOT run: no webkit2gtk, no Playwright browsers at start. Both installed fine by hand in about 3 minutes (same commands as the script). If a later session finds them missing, run the two install lines of `scripts/cloud-setup.sh`.
- Playwright: Chromium and WebKit install and run headless. Browsers live in `/opt/pw-browsers` (`PLAYWRIGHT_BROWSERS_PATH` is preset). `npx playwright install --with-deps chromium webkit` works through the proxy.
- Rust: `cargo test -p core` runs anywhere (no system libraries). The Tauri app crate builds and its tests run once `libwebkit2gtk-4.1-dev` and friends are installed; first build about 4 minutes. `xvfb-run` is present, so the real-runtime window test (`src-tauri/tests/us_001_real_window.rs`) runs here with `xvfb-run -a`.
- Network: https://www.revamp.sg reachable (200 text/html). `https://www.revamp.sg/doa-before-studying?format=json` returns 200 `application/json;charset=utf-8`. https://sunnah.com returns 403 with a Cloudflare challenge page (`cf-mitigated: challenge`) to curl from the sandbox: the site is reachable but blocks non-browser clients; real sunnah.com behaviour is `[manual]`. npm registry, crates index, GitHub, v2.tauri.app reachable.
- No display, no second monitor, no WebView2, no installed app: anything needing those is `[manual]`.

## Session log
One block per session: what shipped, what was verified and how, what is deferred, anything the next session must know.

### Session 1: Foundation, harness, CI and spikes

Branch `claude/hopeful-mendel-gs0pfp` (the branch this cloud session was given; base a97cb20 = origin/main at start).

Plan (stories in order):
1. US-001 app shell. Files: generator scaffold (create-tauri-app 4.7.5, react-ts), `src-tauri/core` (startup window spec), `src-tauri/src/lib.rs` (windows from the spec, read-only presenting channel), capabilities `host.json` / `audience.json`, `src/platform/{bridge,memory,tauri,index}.ts`, `src/host/main.tsx`, `src/audience/main.tsx`, `src/app/routes.ts`, `src/settings/registry.ts`, `src/styles/*`, configs. Tests: core `us_001_ac1_*`, Tauri mock-runtime and real-runtime (Xvfb) window tests, Playwright AC1/AC2/AC3 on the production bundle, jsdom AC2/AC3, repo guard AC3.
2. US-004 target contract. Files: `docs/TARGETS.md`, `tests/contract/*` (bundle smoke, fonts, pdf.js, bridge), fonts via @fontsource, pdfjs-dist legacy, `tests/contract/vite.contract.config.ts`, `tests/fixtures/contract/*.pdf`. Tests: AC1 baseline vs PRD 8.5, AC2 pages + no console errors with network blocked, AC3 fonts loaded + no font CDN, AC4 pdf canvas non-blank, AC5 harness-can-fail tests + recorded red output, AC6 repo test deps vs TARGETS.md.
3. US-006 CI. Files: `.github/workflows/{test,build-windows,build-macos}.yml`. Test: AC1-AC6 repo test parsing the YAML.
4. US-005 spikes. Files: `SPIKES.md`, `spikes/**`, `tests/fixtures/revamp/*`, `docs/MANUAL-CHECKS.md` steps. Tests: AC3, AC4, AC5 repo tests over SPIKES.md and NOTES.md.

US-004-AC5 red output (each contract test with its dependency removed from the build, 3 December 2026):
- Font files deleted from `dist/assets` (`rm dist/assets/*.woff dist/assets/*.woff2`), both engines:
  `US-004-AC3: text in Scheherazade New, DM Sans and Cormorant Garamond reports those fonts loaded ... (/)` and `(/audience.html)`: `Expected [true, true, true] / Received [false, false, false]` (loaded flag per family), chromium and webkit.
  `US-004-AC3: the production bundle contains no request to a font CDN`: `expect(fontFiles.length).toBeGreaterThan(0)  Received: 0`, chromium and webkit.
- pdf.js worker deleted from `tests/contract/dist/assets`: `US-004-AC4: a fixture PDF's first page renders ...`: `Expected: "rendered" Received: "error"`, status text `Error: Setting up fake worker failed: "Failed to ...` (chromium) and `... "Importing ...` (webkit).
- Page scripts deleted from `dist/assets` (`host-*.js`, `audience-*.js`): `US-004-AC2` host and audience, and `US-004-AC6: @tauri-apps/api outside Tauri ...`: `expect(locator).toBeVisible() failed ... element(s) not found`, chromium and webkit.
- Rust: guard removed from `presenting_publish`: `us_001_ac3_audience_window_cannot_publish_presenting_state ... FAILED  panicked: audience publish must be refused`.
- Kept as permanent tests in `tests/contract/us-004-can-fail.spec.ts` (fonts answered 404, worker answered 404; both must report failure) and `tests/repo/us-004-targets.test.ts` ("the check goes red for a dependency added without a contract test").
- Found while doing this: WebKit reports some never-fetched `@font-face` entries (the latin-ext subset) as `loaded`. The font check therefore only looks at faces whose unicode-range covers the sample text. A naive "any face loaded" check passes in WebKit with the font files missing.

What shipped:
- US-001: Tauri 2 scaffold (create-tauri-app 4.7.5, react-ts; id `sg.revamp.presenter`, product "Revamp Presenter"). Windows are created in `src-tauri/src/lib.rs` `build_app()` from `core::windows::startup_windows()` (host `index.html`, audience `audience.html`); `tauri.conf.json` `app.windows` is empty on purpose. Presenting state crosses windows through two commands, `presenting_get` (host and audience) and `presenting_publish` (host only, also refused in code for any other window), event `presenting://state`.
- US-004: `docs/TARGETS.md`, contract suite in `tests/contract/` (bundle, fonts, pdf.js, can-fail), fonts via `@fontsource/*` imported in `src/styles/fonts.css`, `pdfjs-dist` 6.5.438 legacy build.
- US-006: `.github/workflows/test.yml`, `build-windows.yml`, `build-macos.yml`.
- US-005: `SPIKES.md`, `spikes/a..d`, fixtures in `tests/fixtures/revamp/`.

Verified how: Vitest (jsdom and repo tests), Playwright Chromium and WebKit against `dist/` and `tests/contract/dist/` with network blocked, `cargo test` (core, Tauri mock runtime, real runtime under `xvfb-run`). All ran in this sandbox; CI repeats them on the PR.

Not closed here: US-001-AC4 (session 3). Manual, unverified: US-001-AC5, US-001-AC6, US-005-AC1, US-005-AC2, US-005-AC6 (steps in `docs/MANUAL-CHECKS.md`).

For the next sessions:
- Bridge (`src/platform/`): add methods to `HostBridge` and/or `AudienceBridge` in `bridge.ts` and to both `memory.ts` and `tauri.ts`; never give the audience page a state-changing method (`tests/repo/us-001-audience-readonly.test.ts` and `src-tauri/capabilities/audience.json` guard this). The in-memory bridge records state-changing calls in `mutations`.
- New Rust command: add it to `build_app()` in `src-tauri/src/lib.rs`, to the list in `src-tauri/build.rs`, and grant `allow-<command-name>` in the right `src-tauri/capabilities/*.json`.
- New runtime dependency or browser/OS API: contract test first, then a row in `docs/TARGETS.md`; `tests/repo/us-004-targets.test.ts` fails otherwise. The contract test file must name the dependency.
- Browser tests import `test`/`expect` from `tests/harness/fixtures.ts` (network blocked, console errors collected). Run `npm run build && npm run build:contract` before `npx playwright test --reporter=dot`.
- The app crate's tests need a display: `xvfb-run -a cargo test --manifest-path src-tauri/Cargo.toml --workspace`. `cargo test -p core` needs nothing.
- `generate_context!` needs `dist/` to exist: build the web bundle before `cargo build` / `cargo test` of the app crate.
- ESLint blocks `@tauri-apps/*` imports outside `src/platform/` and `Date.now` in `src/`.
- Spike (b) needs `tauri/unstable` for `Window::add_child`; spike (c) needs `xcap` (session 8 adds both with contract tests). Spike (f): keep `createUpdaterArtifacts` off in the committed config (see Decisions).
- Placeholder Home: `src/host/main.tsx` shows a heading until session 2 registers route id `home` in `src/app/routes.ts`. The audience page shows the Revamp idle screen until session 3 mounts the renderer.

Pull request: https://github.com/mdalfianahmad/revamp-presenter/pull/1 (CI evidence and the completion gate report are in its description).

## Accepted review findings (orchestrator)
NON-BLOCKING review findings the orchestrator accepted at merge. One line each. Later sessions: fix any that fall in your scope.

- S1 · PR #1 · Labels as literals in `src/audience/main.tsx:18` (idle alt "Revamp", caption "REVAMP.SG") and `src/host/main.tsx:11` ("Home"). Session 2/3 should move them to config or the owning module.
- S1 · PR #1 · US-001-AC1 test (`tests/browser/us-001-shell.spec.ts:39`) checks `[data-route="home"]`, which is always present. Tighten to assert real Home content once session 2 registers Home.
- S1 · PR #1 · US-004-AC6 checker (`tests/harness/targets.ts:323`) passes if the dependency name appears anywhere in the contract file, including a comment. Weak but matches the brief.
- S1 · PR #1 · Gate item 11: root `.gitignore` was edited then restored (b6eae63); net diff clean. Disclosed in the PR.
- S1 · PR #1 · 11 commits instead of one per story. Merged with a merge commit as RUN-ALL requires.
- S1 · PR #1 · Branch `claude/hopeful-mendel-gs0pfp` instead of `session/1-foundation-spikes` (sandbox push restriction). Recorded under Decisions.
- S1 · PR #1 · `test.yml` path filter `**/*.md` is wider than PRD 8.7 `*.md` (root only). Not recorded as a decision by the session.
- S1 · PR #1 · Repo tests read Markdown files (PRD.md, docs/TARGETS.md, SPIKES.md, NOTES.md) whose docs-only pushes skip CI, so `main` can go red unseen until the next code push.
- S1 · PR #1 · Presenting channel (`presenting_get`/`presenting_publish`, bridge `requestPresenting`/`onPresenting`/`publishPresenting`) built ahead of session 3; names now fixed for area F.
- S1 · PR #1 · `tauri.conf.json` has `"csp": null` and NSIS options (PRD 8.6) not set yet. Owned by sessions 5 and 9.
- S1 · PR #1 · Wrong path in comment `src-tauri/Cargo.toml:21` (`tests/repo/targets.test.ts` → `tests/repo/us-004-targets.test.ts`).
- S1 · PR #1 · US-005-AC1/AC2 lack a `[manual]` tag in the PRD but the brief treats them as manual. PRD/brief disagreement for Alfian; steps are in docs/MANUAL-CHECKS.md.

### Session 2: Config store, logging, navigation and resource editor

Branch `session/2-config-navigation` (base e789e65 = origin/main at start; checked).

Plan (stories in order, files, tests):
1. US-002 config store. Rust `src-tauri/core/src/config_store.rs` (file I/O only: load, corrupt rename, temp-then-rename save, newer-version guard; `serde_json` added to core) with `core/tests/us_002_config_store.rs`; commands `config_load`/`config_save` in `src-tauri/src/config.rs`. TS `src/config/` (schema, `seed.ts` = the only file with seeded URLs, `migrate.ts`, `validate.ts`, `store.ts` serialised saves, React provider); bridge methods `configLoad`/`configSave` in bridge, memory, tauri. Tests AC1..AC7 (Vitest with fixtures `tests/fixtures/config/v1.json`, `newer.json`, `unknown-keys.json`; cargo for AC2/AC3/AC4/AC6 on the real file system).
2. US-003 logging. Rust `core/src/log.rs` (append, rotate at 1 MB, keep 5 files) + `src-tauri/src/log.rs` commands + `open_folder.rs` (OS-specific, listed in docs/PLATFORM.md). TS `src/log/` (error catalogue `errors.ts`, `format.ts`, `report.ts`, injectable clock). Tests AC1..AC4; AC5 manual.
3. US-007..US-010 shell and navigation: `src/nav/` (pure nav reducer, Home, Hub, List, Breadcrumb, strings, logos), `src/app/shell/` (rail, top bar, outlet with empty status and preview slots), route line in `src/app/routes.ts`. Tests: Vitest component tests + Playwright (US-007-AC3 computed styles, logos load).
4. US-041 Settings screen shell (`src/settings/screen/`), Resources card (`src/settings/cards/resources/`), About card with Open log folder (`src/settings/cards/about/`), registry lines. Tests AC1..AC8 (AC8 = repo test over the source tree).

What shipped:
- US-002: `src-tauri/core/src/config_store.rs` (load, corrupt rename, temp-then-rename save under one lock, newer-version refusal), commands `config_load` and `config_save` in `src-tauri/src/app_files.rs`; `src/config/` (`schema.ts`, `seed.ts` = the only file with seeded URLs and labels, `migrate.ts`, `validate.ts`, `store.ts` with queued saves, `react.tsx`); bridge methods `configLoad`, `configSave` (bridge, memory, tauri).
- US-003: `src-tauri/core/src/log.rs` (append, rotate at 1 MB, 5 files), commands `log_append`, `log_open_folder` (`src-tauri/src/open_folder.rs`, OS-specific, in `docs/PLATFORM.md`); `src/log/` (`errors.ts` catalogue, `format.ts`, `report.ts`, `clock.ts`, `react.tsx`).
- US-007 to US-010: `src/nav/` (pure reducer `model.ts`, Home, Hub, List, Breadcrumb, Placeholder), `src/app/shell/` (ShellApp, Rail, TopBar, Outlet, slots), route `home` registered in `src/app/routes.ts`.
- US-041: `src/settings/screen/`, `src/settings/cards/resources/`, `src/settings/cards/about/` (Open log folder only), cards registered in `src/settings/registry.ts`.

For the next sessions:
- The host window is one route, `home`, whose component is `HostShell`. Inside it navigation is a reducer (`src/nav/model.ts`); views are `home hub list page quran pdf sunnah settings`. To build a content view, register a route with id `view:<name>` (for example `view:quran`) in `src/app/routes.ts`; the outlet renders it instead of the placeholder. Read the entry with `useNav().current` (`view`, `nodeId`, `params`: quran `{mode:"surah",surah}` or `{mode:"juz",juz}`; pdf `{slot}`). Open a node with `useNav().open(node)`.
- Read and change config with `useConfigState()` and `useConfigStore().update((draft) => {...})` (queued, temp-then-rename, refused when the file is from a newer version). Never write `config.json` any other way. Add new keys to `seedConfig()` so older files get defaults.
- Show an error with `useLogger().report(code, detail)`: it returns the "sentence. Code X." text and writes the log line. New codes go in `src/log/errors.ts` (a repo test forbids "Code X-Y" literals anywhere else).
- Shell slots (`registerSlot` in `src/app/shell/slots.tsx`): `status`, `preview` (top bar), `railPresent`, `railBlack`, `railScreenshot`.
- The audience page still reads no config (`idle.screen` is session 3). Bridge config methods are host-only.
- Tag for a `page` item with `render: auto`: `itemTag(node, found)` in `src/nav/tags.ts` takes the fetched kind; session 5/6 passes it (US-009-AC5 is theirs).
- Tests: component tests render the shell with `renderShell` (`tests/unit/helpers/render-shell.tsx`) on the in-memory bridge with a config file; the memory bridge has `files()`, `logLines()`, `killNextWriteAfterTemp()`.

Not closed here: US-009-AC5 and US-010-AC5 (other sessions, as briefed). Manual, unverified: US-003-AC5, US-007-AC5 (steps in `docs/MANUAL-CHECKS.md`).

Found, not fixed (outside this session's file scope): `src/host/main.tsx:11` still holds the literal "Home" placeholder (accepted S1 finding; it is now unreachable because the `home` route exists); `tests/browser/us-001-shell.spec.ts:39` still checks the always-present `data-route="home"` wrapper (my tests assert the real Home content instead).

#### Session 2 follow-up: test-first rewrite and file scope

Branch `session/2-config-navigation` (PR #2), checked out from origin; base e789e65 = origin/main (checked with `git merge-base`). Fixed exactly the two failed gate items of the first run: 7 (TDD) and 11 (file scope).

Item 7, a test-first rewrite in a follow-up (not the original order of work). `src/log/**`, `src/settings/screen/**`, `src/settings/cards/resources/**` and `src/settings/cards/about/**` were replaced by stubs with the same exports that do nothing (commits e5419d9 "US-003 red:", b3c9f02 "US-041 red:"), the tests were run, then the code was written again until green (88b7fb8 US-041, f9a7906 US-003). Red output before the code, assertion level:
- Against the stubs (Vitest, 29 of 103 failed): US-003-AC1 `expected 0 to be greater than 0` (catalogue empty) and `expected '' to be 'Unsupported item. Code NAV-TYPE.'`; US-003-AC2 `expected [] to deeply equal [ Array(1) ]` (no log line); US-003-AC4 `expected '' to contain 'https://example.test/x'`; US-002-AC4 and AC6 `expected '' to be 'Settings file was damaged and has bee…'`; US-008-AC5 `expected '02Odd one' to contain 'Unsupported item. Code NAV-TYPE.'`; every US-041 test and US-010-AC4 (rail Settings) `expected undefined to be 'settings'`. Playwright US-041-AC1..AC3, Chromium and WebKit: the resource list never appeared.
- Proxies found and strengthened before the code (they passed against the stubs): US-003-AC2 "one line" (`"".split` has length 1) now asserts the exact line; US-003-AC4 "Arabic" and "HTML" now assert the exact line written with `[content omitted]` (an empty OMITTED made `toContain` pass); US-003-AC4 "long detail" now asserts the 200/300 bounds and the cut text; the US-003-AC1 repo test now also checks every error code used in `src/` is in the catalogue with a sentence (red: `src/config/store.ts: CONFIG-NEWER: expected false to be true`); the US-041-AC1 read-only test passed with no read-only handling in the editor (the store refused the save), it now asserts the notice, read-only fields, disabled Restore and zero saves (red: `expected +0 to be 59`). Test helpers now assert a row or field exists, so a missing field is an assertion failure, not a TypeError.
- Staged red for US-041 with the Settings screen written and the card stubbed: all 17 `the resource list on the Settings screen: expected null not to be null`; with the card written and `EditableField` stubbed: `label field of node home: expected null not to be null`, `url field of node recharge ...`, `surah field of node nor-07 ...`.
- New About card tests (`tests/unit/us-003-about.test.tsx`, US-003-AC2: an Open log folder failure shows the LOG-OPEN message and writes one log line; success shows and logs nothing), red first: `Open log folder button: expected null not to be null`.
- Mutation checks after green: saving per keystroke turns 3 US-041 tests red (`expected 5 to be 1`); dropping the Arabic guard turns US-003-AC4 red.

Item 11: the four Rust test files were moved into owned files and deleted (see Decisions). `docs/TARGETS.md` names the new contract test files for `serde_json` (core) and the OS file manager. `git diff --name-only origin/main...HEAD` now holds only: the brief's own files, the shared extension points as the orchestrator ruled, NOTES.md and docs/MANUAL-CHECKS.md, TARGETS.md, PLATFORM.md.

Also: the About card comment named US-003-AC5, which made the coverage script count a manual criterion as covered; the ID was removed. `docs/MANUAL-CHECKS.md` US-003-AC5 macOS step 4 had an example (press Esc) that shows no error; replaced by a damaged `config.json`.

Full run, once: Vitest 15 files, 107 tests passed; Playwright 44 passed (22 Chromium, 22 WebKit, 7 spec files); `xvfb-run -a cargo test --workspace`: core 16, app lib 3, us_001 tests 2+1+1, all passed; build, typecheck, lint, cargo check clean; `sha256sum -c data/SHA256SUMS` all OK.

## Run history (orchestrator)
- 3 December 2026 · Run stopped at session 2: the review of PR #2 after its one follow-up returned DO NOT MERGE (4 BLOCKING: US-002-AC2 save path untested, US-003-AC4 test asserts PDF text is logged, US-041-AC7 proxy, US-002-AC4/AC6 on-screen notice untested). Alfian decided: move US-041-AC7 to session 3 (prompts/S2, prompts/S3 and SESSIONS.md edited) and continue. One more fix session runs on PR #2 for the other three findings.

### Session 2 fix 2: review findings on PR #2

Branch `session/2-config-navigation` (PR #2). Merged origin/main 61f5473 first (NOTES.md conflict: both sides kept, in order). Fixed exactly the four BLOCKING review findings, plus non-blocking 4 (fsync) and the surah limit.
- US-002-AC2: `ConfigStore::save` now writes `config.json.tmp` itself (`write_temp_then_rename`), syncs it (`sync_all`) and renames. `ConfigStore::with_step_hook` lets a test stop the save at `SaveStep::TempHalfWritten` or `SaveStep::TempWritten`, as a kill would. The three AC2 tests drive `save`, not a helper; the public `write_atomic*` helpers are gone. Red before the hook was wired: `the killed save reports an error` (x2) and `save went through both steps left: []`; the same three go red when `save` is changed to `fs::write(self.path(), ..)`.
- US-003-AC4: metadata-only log API (see Decisions). Red against the old truncating code: `PDF text: "%PDF" in ... os=CONFIG-SAVE: cannot parse %PDF-1.7 Week 3: ...` and the HTML/Arabic/misuse/config-save tests failing on the expected metadata line (7 of 12).
- US-002-AC4/AC6 on screen: `tests/unit/us-002-notice.test.tsx` renders the shell from a damaged file and from `newer.json` and asserts the exact alert text. With `<Notice />` removed: `expected null to be 'Settings file was damaged and has bee…'` and `expected null to be 'Settings were made by a newer version…'`.
- US-041-AC7: its test deleted; moved to session 3 by Alfian's decision. Nothing in src/ or tests/ names it now.
- Surah limit: `SURAH_MIN`, `SURAH_MAX`, `isSurahNumber` in `src/config/schema.ts`, imported by `validate.ts`, `migrate.ts`, `nav/model.ts`.
- For later sessions: log with `useLogger().report(code, detail)` where `detail` is metadata (`url`, `status`, `os`, `bytes`, `kind`, `version`, `index`, `node`, `cause`); for a caught error pass `detailFromError(e)`. Never put a message or content into a log. New `kind` values go in `LOG_KINDS` (`src/log/errors.ts`).

### Session 2 fix 3: two re-review findings on PR #2

Branch `session/2-config-navigation` (PR #2). Merged origin/main 88f0cf5 first (SESSIONS.md scope line, STOPPED.md), then removed STOPPED.md in its own commit as Alfian authorized. Fixed exactly the two BLOCKING re-review findings; nothing else in src/ changed.
- US-003-AC2: `tests/unit/us-002-notice.test.tsx` now starts the shell from a damaged config and from `newer.json` (configVersion 9999) and asserts the log holds exactly `2026-12-03T10:00:00.000Z CONFIG-CORRUPT kind=renamed index=1` and `2026-12-03T10:00:00.000Z CONFIG-NEWER version=9999` (FIXED_CLOCK), plus no line for a valid config. Red with `logger.report` in `setNotice` replaced by `userMessage`: `AssertionError: expected 0 to be greater than 0` (both); with the call doubled: `expected [ …(2) ] to deeply equal [ Array(1) ]` (both).
- US-041-AC8: `tests/harness/seed-scan.ts` parses each script with the TypeScript compiler (already a dev dependency; test code only) and checks string literals, template literal text, JSX text and JSX attribute strings for a seeded label standing as its own word (not inside READY, READ-ONLY, CONFIG-READ, REVAMP.SG). Comments and identifiers are not checked. New self-tests for JSX text, template literals, labels inside longer strings, and the no-false-positive cases. Red before the scan change: 3 self-tests (`expected [] to deeply equal [ 'PRE-CLASS ZIKIR' ]`, `... [ 'Doa after class' ]`, `... [ 'REMIND' ]`). Scratch `<span>PRE-CLASS ZIKIR</span>` in `src/nav/Home.tsx`: the repo test fails with `expected [ { file: 'nav/Home.tsx', …(2) } ] to deeply equal []` (the old scan stayed green on the same change); scratch removed.
- Full run, once: Vitest 16 files, 119 tests; Playwright 44 (22 Chromium, 22 WebKit, 7 spec files); `xvfb-run -a cargo test --workspace`: core 17, app lib 3, us_001 2+1+1; build, typecheck, lint, cargo check clean; `sha256sum -c data/SHA256SUMS` 7 OK.
- S2 · PR #2 · US-003-AC2: no test asserts NAV-TYPE writes exactly one log line (`src/nav/Unsupported.tsx:9`, test `tests/unit/us-008-hubs.test.tsx:194` checks only that one exists).
- S2 · PR #2 · US-041-AC8: seeded URL `https://www.revamp.sg/doa-before-studying` appears in a non-fixture test (`tests/unit/us-003-log.test.ts:108,111`); the scan only searches `src/`. Matches the brief ("the source"), not the PRD wording.
- S2 · PR #2 · US-041-AC8: the scan skips the root label "Home" (`tests/harness/seed-scan.ts:43`), so "Home" literals in `src/nav/strings.ts:14` and `src/host/main.tsx:11` are unchecked.
- S2 · PR #2 · STOPPED.md deletion was authorized by Alfian in the orchestrator session (fix 3).
- S2 · PR #2 · `src-tauri/build.rs:5-12` command list reformatted to multiple lines (cosmetic; ruling says append only).
- S2 · PR #2 · Rust tests without criterion IDs: `src-tauri/src/app_files.rs:253`, `:269`, `src-tauri/src/open_folder.rs:311`.
- S2 · PR #2 · Contract tests for `serde_json` (core) and the OS file manager live in Rust `mod tests`, not `tests/contract/`; documented in docs/TARGETS.md. The open_folder one checks only the command shape.
- S2 · PR #2 · Commit conventions: US-002 and US-003 share commit 002c2c0; merge and STOPPED.md commits carry no story ID.
- S2 · PR #2 · US-010-AC4 rail Quran reads `quran.lastSurah` (not in the PRD key list). Session 7 must write it, or rail Quran always opens surah 1.
- S2 · PR #2 · US-041-AC3/AC4/AC5 inline validation messages have no error code (PRD wording) while US-003-AC1 says every user-visible error has one. PRD question for Alfian.
- S2 · PR #2 · Surah limit, URL check: `src/config/validate.ts:22` startsWith is case-sensitive (`HTTPS://` rejected). Minor.
- S2 · PR #2 · Session 2 needed the original run, one recovery and two Alfian-authorized fixes (review findings: US-002-AC2 save path, US-003-AC4 content in logs, US-002-AC4/AC6 on-screen notice, US-003-AC2 notice log line, US-041-AC8 JSX label scan). All closed before merge.

### Session 3: Presenting core: send, control bar, keyboard, audience renderer

Branch `session/3-presenting-core` (base b8bf516 = origin/main at start; checked with `git rev-parse`).

Plan (stories in order, files, tests):
1. US-033 + US-001-AC4 audience renderer. `src/presenting/{types,validate,limits,strings}.ts`, `src/audience/render/{AudienceRenderer,SafeHtml,useAudienceView}`, `src/audience/main.tsx` (mount, one state request). Tests: `tests/unit/us-033-audience-render.test.tsx` (AC1, AC2, AC4, AC5, AC6, US-001-AC4), `tests/browser/us-033-audience.spec.ts` (pixels, computed styles, reload), contract `tests/contract/us-033-domparser.spec.ts`.
2. US-028 Send. `src/presenting/{reducer,PresentingProvider,SendToScreen,screen}.tsx`, shell mount. Tests: `tests/unit/us-028-send.test.tsx` (AC2..AC6, AC8, US-041-AC7, US-010-AC5), reducer tests.
3. US-029 control bar. `src/host/controlbar/ControlBar.tsx`. Tests: `tests/unit/us-029-controlbar.test.tsx`.
4. US-030 key router. `src/presenting/keys.ts`. Tests: `tests/unit/us-030-keyboard.test.tsx`.
5. US-031 Black, Stop, rail Present. `src/host/controlbar/RailButtons.tsx`. Tests: `tests/unit/us-031-black-stop.test.tsx`.
6. US-032 status and preview. `src/host/preview/{Preview,StatusDot}.tsx`. Tests: `tests/unit/us-032-status-preview.test.tsx`.
7. US-049 host layout. Fixture host page `tests/contract/pages/host-fixture.*` (real shell + fixture view with the real Send to screen), bridge `setMinWindowSize`. Tests: `tests/browser/us-049-layout.spec.ts`, `tests/unit/us-049-min-size.test.tsx`.

What shipped:
- `src/presenting/`: `types.ts` (five kinds, state, AudienceView), `validate.ts`, `reducer.ts` (send with copy, restore, page, scroll, zoom, black, stop, toggleKeyboard), `limits.ts` (every zoom and scroll limit and step, layout numbers), `keys.ts` (key router, `useHostKeys`), `metrics.ts`, `screen.ts`, `applies.ts`, `strings.ts`, `PresentingProvider.tsx` (publishes on change, key listener, min window size), `SendToScreen.tsx`, `HostTextColumn.tsx`.
- `src/audience/render/`: `AudienceRenderer.tsx` (idle, black, slides, pdf, image, text; quran is a placeholder `QuranPage` for session 7), `SafeHtml.tsx`, `useAudienceView.ts`; `src/audience/main.tsx` mounts it and requests state once on load.
- `src/host/controlbar/` (ControlBar, BlackButton shared by rail and bar, RailPresent, RailBlack), `src/host/preview/` (Preview, StatusDot). Mounted in `src/app/shell/ShellApp.tsx` (provider, bar, four slots).
- Bridge: `setMinWindowSize` (bridge, memory with `minWindowSize()`, tauri), host capability `core:window:allow-set-min-size`. Contract test `tests/contract/us-033-domparser.spec.ts`; TARGETS rows for DOMParser and the window minimum size.
- Out of scope, disclosed: one line `DISPLAY-NONE` in `src/log/errors.ts`.

Verified how (one full run): Vitest 23 files, 225 tests; Playwright 94 tests (47 Chromium, 47 WebKit, 13 spec files); `xvfb-run -a cargo test --workspace` core 17, app lib 3, us_001 2+1+1; build, build:contract, typecheck, lint, cargo check clean; `sha256sum -c data/SHA256SUMS` 7 OK; coverage 93/288 (53 before; all 40 criteria of this session covered).

TDD red output (before the code): US-033 against a stub renderer, 15 of 18 failed (`expected  to have a length of 1 but got +0`, `expected 'idle' to be 'black'`); US-028 against a no-op reducer, 20 of 22 failed (`expected 'idle' to be 'live'`; shell tests `expected 0 to be greater than 0`: nothing published); US-029 16 of 20 (`expected +0 to be 1`, `expected 160 to be 180`); US-030 13 of 19 (`expected { to: 'host' } to deeply equal { to: 'live', …(1) }`, `ArrowRight: expected false to be true`); US-031 8 of 11 (`expected 'Present' to be 'Stop'`); US-032 12 of 12 (elements missing); US-049 unit 3 of 4 (`expected [ 'core:default', …(6) ] to include 'core:window:allow-set-min-size'`), browser AC1/AC3 timed out with no fixture view. DOMParser contract with the API deleted: `ReferenceError: DOMParser is not defined` (Chromium), `Can't find variable: DOMParser` (WebKit).

For the next sessions:
- Content views (5, 7, 8): render `<SendToScreen content={() => ({ kind, title, payload })} />` once; Send copies it. Register key handlers with `useHostKeys(handler)` (return true when handled), never a window listener: the router gives the six keys to live content while live with keyboard on. Import limits from `src/presenting/limits.ts`. Wrap text view text in `HostTextColumn`.
- Session 4: call `setSecondDisplay(bool)` from `src/presenting/screen.ts` when displays change; presenting state must not change.
- Session 7: replace `QuranPage` in `src/audience/render/AudienceRenderer.tsx`; `quran` payload is `{verses, textMode, scale, page, pageCount}`.
- Session 8: Sunnah's Send to screen starts the screenshot flow and then sends `{kind: "image", payload: {png: "data:image/png;base64,..."}}`.

Not closed here: US-028-AC1, US-028-AC7, US-033-AC3 (other sessions, as briefed). Manual, unverified: US-033-AC7 (steps in `docs/MANUAL-CHECKS.md`).

### Session 3 follow-up: US-049-AC4 real-window test, scope rulings

Branch `session/3-presenting-core` (PR #3), origin/main already contained in the branch (no merge needed).
- Gate item 4 (US-049-AC4 was a proxy): added `src-tauri/tests/us_049_min_window_size.rs` (ruling B) and its `[[test]]` entry (`harness = false`) in `src-tauri/Cargo.toml`. It builds the app with `build_app` and the real context, serves the production `dist/` at the configured `devUrl` (where a debug build loads its pages), waits for the host page to finish loading, then resizes the host to 1100x700 (observed) and asks for 800x500. Red with the page's `setMinWindowSize` call removed and `dist/` rebuilt: `asked the host window for (800.0, 500.0); its inner size is Some((800.0, 500.0)), below the 1024x600 minimum`. Green with the call restored: `asked the host window for (800.0, 500.0); its inner size is 1024x600`. Xvfb with no window manager does enforce GTK's minimum (checked).
- Found on the way: a debug `cargo test` build of the app loads `http://localhost:1420/` (devUrl), not `dist/`; session 1's `us_001_real_window.rs` therefore sees a page that fails to load (it only checks the URL path, which stays true). Recorded, not changed (not this session's file).
- Gate item 11: `src/log/errors.ts` diff against origin/main is one appended line (`DISPLAY-NONE`), in scope under ruling A. Rulings A and B recorded under "Decisions for Alfian".

- Verified (one full run): Vitest 23 files / 225 tests; Playwright 94 (Chromium and WebKit, 13 spec files); `xvfb-run -a cargo test --workspace` core 17, app lib 3, us_001 2+1+1, us_049 1; build, build:contract, typecheck, lint, cargo check clean; `sha256sum -c data/SHA256SUMS` 7 OK; coverage 93/288, all 40 automated criteria of this session covered. CI run 47093804258 on a2ea524: success; its log shows `asked the host window for (800.0, 500.0); its inner size is 1024x600` and `test us_049_ac4_host_window_cannot_be_resized_below_1024x600 ... ok`. `docs/TARGETS.md` row for the window minimum size now names the real-window test.
- Gate: 16/16. Not closed (as briefed): US-028-AC1, US-028-AC7, US-033-AC3 (other sessions); US-033-AC7 manual, unverified.
- S3 · PR #3 · US-049-AC3 is measured on `HostTextColumn` in a fixture page (`tests/browser/us-049-layout.spec.ts:175`). Session 5's text view must use `HostTextColumn`, and that test should point at the real view.
- S3 · PR #3 · US-049-AC1: "Send to screen" is reachable in the fixture only because the fixture sets `overflow:auto` (`tests/contract/pages/host-fixture.tsx:250`). Content views (sessions 5, 7, 8) need the same check.
- S3 · PR #3 · Orchestrator rulings A (`src/log/errors.ts` append-only shared) and B (new real-window test files `src-tauri/tests/us_<nnn>_*.rs` plus `[[test]]` entry) were made by the orchestrator without Alfian; recorded in SESSIONS.md and listed in BUILD-POINT for confirmation.
- S3 · PR #3 · Stale Decisions lines: `NOTES.md` "Reported as gate item 11 FAIL" (now PASS under ruling A) and "US-049-AC4 not observed headless" (now observed by the real-window test).
- S3 · PR #3 · PR table cites weaker unit tests for US-029-AC6, US-033-AC6, US-033-AC4; real evidence is `tests/browser/us-029-controlbar.spec.ts:11` and `tests/browser/us-033-audience.spec.ts:287`, `:324`.
- S3 · PR #3 · Audience bundle imports `seedConfig()` for the default idle screen (`src/audience/render/AudienceRenderer.tsx:11,21`), pulling the whole seed tree into the audience page.
- S3 · PR #3 · Text payload `zoom` not range-checked 100–260 in `src/presenting/validate.ts:30`.
- S3 · PR #3 · Idle "REVAMP.SG" caption (design/Audience.dc.html:33) dropped without a recorded deviation; `.audience-idle*` rules in `src/styles/audience.css` now unused.
- S3 · PR #3 · Host adopts bridge state on load (`restore` action): no criterion, disclosed, reversible.
- S3 · PR #3 · Session 1's `us_001_real_window.rs` loads `http://localhost:1420/` where nothing is served in a debug test build; it passes on URL path only.
- S3 · PR #3 · Session 3 needed one recovery (US-049-AC4 proxy → real-window test; `DISPLAY-NONE` scope → ruling A).

### Session 4: Displays: detection, placement, fallback, display settings

Branch `session-4-displays` (the prompt names no branch; `prompts/S4-displays.md` says `session/4-displays`), created from main a06a848 = origin/main at start (`git rev-parse HEAD origin/main`, equal). `sha256sum -c data/SHA256SUMS`: 7 OK.

Plan (stories in order, files, tests):
1. US-034 placement. `src/displays/{types,limits,strings,monitors,placement}.ts`: `monitorIds` (name, plus position when two monitors share a name), pure `place(input)`, `windowSpecFor(placement)` (borderless fullscreen spec or the 1280x720 fallback spec). Tests `tests/unit/us-034-placement.test.ts`: AC1 (pure, returns the three outcomes, no bridge touched), AC2 (2 monitors, 3 monitors), AC3 (named monitor, even primary; not connected = auto), AC4 (borderless; never fullscreen on the host monitor, property check over every combination of 1..4 monitors).
2. Bridge + Rust. `src/platform/{bridge,memory,tauri}.ts` get `listMonitors`, `audienceApply`, `onAudienceClosedByUser`; the memory bridge models the audience window like the Rust side (one window; created, moved or destroyed). `src-tauri/src/windows.rs` (commands `monitors_list`, `audience_apply`), registered in `lib.rs`, `build.rs`, `capabilities/host.json`. Real-window test `src-tauri/tests/us_036_audience_window.rs` (ruling B): 20 applies leave one window; app destroy is not a user close.
3. US-035 + US-036 controller. `src/displays/{controller,scheduler,runtime}.ts(x)`: poll every 2 s, re-run placement on a change, serialised applies, user close of the fallback window = Stop, nothing else touches presenting state. Tests `tests/unit/us-035-fallback.test.ts` (AC1..AC4), `tests/unit/us-036-changes.test.ts` (AC1..AC4).
4. US-040 Display card. `src/settings/cards/display/{DisplayCard,strings}.tsx`, registry line. Tests `tests/unit/us-040-display-settings.test.tsx` (AC1..AC5, AC6 unit), `tests/browser/us-040-settings.spec.ts` (AC6 audience bundle, AC7 at 1024x600, Chromium and WebKit).
5. Manual steps for US-034-AC5/AC6, US-036-AC5/AC6 into `docs/MANUAL-CHECKS.md`; `docs/PLATFORM.md` row for `windows.rs`; `docs/TARGETS.md` rows (monitor list, fullscreen on a monitor).
