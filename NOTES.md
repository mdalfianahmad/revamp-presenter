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
