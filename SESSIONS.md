# Session plan

Read by: Alfian, and the orchestrating session. Build sessions do not read this file.

9 sessions, run one after another. Each assumes the one before is merged and green. Every one of the 288 criteria in PRD.md is assigned to exactly one session (checked by script on 3 December 2026).

## The sessions

| # | Scope | Stories | Criteria (auto / manual) | Model | Prompt |
|---|---|---|---|---|---|
| 1 | Foundation, harness, CI and spikes | US-001, US-004, US-005, US-006 | 18 / 5 | Opus | `prompts/S1-foundation-spikes.md` |
| 2 | Config store, logging, navigation and resource editor | US-002, US-003, US-007, US-008, US-009, US-010, US-041 | 35 / 2 | Sonnet | `prompts/S2-config-navigation.md` |
| 3 | Presenting core: send, control bar, keyboard, audience renderer | US-028, US-029, US-030, US-031, US-032, US-033, US-049 | 40 / 1 | Opus | `prompts/S3-presenting-core.md` |
| 4 | Displays: detection, placement, fallback, display settings | US-034, US-035, US-036, US-040 | 19 / 4 | Sonnet | `prompts/S4-displays.md` |
| 5 | Resource pages, sanitiser, slide viewer and PDFs | US-011, US-012, US-013, US-014, US-015, US-016, US-017, US-018 | 41 / 2 | Opus | `prompts/S5-pages-pdf.md` |
| 6 | Offline cache and Prepare for offline | US-042, US-043 | 14 / 0 | Sonnet | `prompts/S6-offline-cache.md` |
| 7 | Quran view, paging, bookmark and credits | US-019, US-020, US-021, US-022, US-023, US-024, US-025, US-026, US-027 | 53 / 1 | Opus | `prompts/S7-quran.md` |
| 8 | Embedded sunnah.com and screenshot | US-037, US-038, US-039 | 20 / 2 | Opus | `prompts/S8-sunnah-screenshot.md` |
| 9 | Installer, update check, quit handling and release | US-044, US-045, US-046, US-047, US-048 | 23 / 8 | Opus | `prompts/S9-lifecycle-updates.md` |

Model reasons:

- Session 1, Opus: Everything later inherits this scaffold, the bridge and the test harness. Errors here compound through eight sessions.
- Session 2, Sonnet: Bounded build-out against a clear spec. The atomic-write and migration criteria are specific enough to test directly.
- Session 3, Opus: This is the product's one hard guarantee: the audience sees only what was sent. It is the boundary every content session builds on.
- Session 4, Sonnet: The logic is one pure function with a clear truth table. The real-window behaviour cannot be tested here at all and is manual.
- Session 5, Opus: It renders HTML fetched from the internet inside the app. The sanitiser and content security policy are a security boundary.
- Session 6, Sonnet: Small, bounded, one interface to implement. The crash and concurrency criteria are explicit.
- Session 7, Opus: The text must never be altered. The paginator is the hardest logic in the app and the integrity tests are the ones that matter most to the user.
- Session 8, Opus: Native, platform-specific, built on spike results, and it embeds a remote site next to the app. Judgement-heavy and impossible to see in the sandbox.
- Session 9, Opus: Release pipeline, update signing and data survival are hard to reverse once a version is on a laptop.

The review pass after each session (`prompts/REVIEW.md`) always runs on Opus, in a fresh context that did not write the code.

## Criteria that moved between sessions

A criterion is closed by the session that can actually observe it, which is not always the session that owns its story.

| Criterion | Story's session | Closed in | Why |
|---|---|---|---|
| US-001-AC4 | 1 | 3 | Needs presenting state to exist |
| US-010-AC5 | 2 | 3 | Needs presenting state to exist |
| US-041-AC7 | 2 | 3 | Needs presenting state and Send to exist (moved by Alfian, 3 December 2026, after the session 2 review) |
| US-009-AC5 | 2 | 5 | Needs the page fetcher |
| US-049 (all) | 2 | 3 | The control bar and Send button are the last shared controls |
| US-041 (all) | Settings | 2 | Shares the resource tree with navigation |
| US-040 (all) | Settings | 4 | Needs the monitor list |
| US-033-AC3 | 3 | 7 | Needs the verse paginator |
| US-028-AC1 | 3 | 8 | Every content view exists only after session 8 |
| US-028-AC7 | 3 | 8 | Sunnah's Send starts the screenshot flow |
| US-014-AC5 | 5 | 8 | The Sunnah surface is built in session 8 |

## File ownership

Checked with `check_disjoint.py` on 3 December 2026: no two sessions own the same path, and every shared file is a declared extension point.

| Session | Owns |
|---|---|
| 1 | package.json, package-lock.json, tsconfig*.json, vite.config.ts, vitest.config.ts, playwright.config.ts, eslint config, index.html, audience.html<br>src-tauri/** (scaffold: Cargo.toml, tauri.conf.json, capabilities, src/main.rs, src/lib.rs, icons) and src-tauri/core/** (pure crate, empty modules)<br>src/platform/** (bridge interface, in-memory implementation, Tauri implementation)<br>src/host/main.tsx and src/audience/main.tsx (entry pages and minimal shells only)<br>src/styles/** (tokens from the design, bundled font files and @font-face)<br>src/app/routes.ts and src/settings/registry.ts (empty registries with the append convention documented in a header comment)<br>tests/** (harness, setup, contract suite, fixtures)<br>.github/workflows/** (test.yml, build-windows.yml, build-macos.yml)<br>docs/TARGETS.md, docs/PLATFORM.md, SPIKES.md, spikes/** (throwaway spike code, excluded from the bundle) |
| 2 | src/config/** (schema, seed tree, validation, migrations)<br>src-tauri/core/src/config_store.rs and src-tauri/core/src/log.rs, plus their commands in src-tauri/src/<br>src/log/**<br>src/nav/** (Home, hub, list, breadcrumb, back)<br>src/app/shell/** (shell layout: rail, top bar, route outlet). The status dot and preview slots are empty placeholders for session 3<br>src/settings/screen/** (Settings screen shell), src/settings/cards/resources/**, src/settings/cards/about/** (with "Open log folder" only) |
| 3 | src/presenting/** (state types, reducer, limits.ts with every zoom and scroll limit and step, SendToScreen component, key router)<br>src/audience/render/** (renderer for slides, pdf, text, image, idle, black; the quran kind renders a placeholder until session 7)<br>src/host/controlbar/**, src/host/preview/**, status dot<br>Declared edits to earlier sessions' files: src/app/shell/** (session 2) only to mount the control bar, preview, status and the rail Present/Black buttons; src/audience/main.tsx (session 1) only to mount the renderer and request state on load |
| 4 | src/displays/** (placement function, monitor polling, audience window controller)<br>src-tauri/src/windows.rs (create, move, fullscreen, close the audience window; list monitors)<br>src/settings/cards/display/** (Present to, fallback option, idle screen, default text size) |
| 5 | src/pages/** (fetch through the bridge, extractor, sanitiser, PageStore interface with an in-memory implementation)<br>src/slides/** (the one slide viewer used by web slides and PDFs)<br>src/text/** (text view)<br>src/pdf/** (pdf.js loader, PDF view)<br>src-tauri/src/fetch.rs (HTTP GET, http/https only, 15 s timeout) and src-tauri/core/src/pdf_store.rs with its command<br>src/settings/cards/pdf/**<br>content security policy in src-tauri/tauri.conf.json and the two html entry files |
| 6 | src/offline/** (disk PageStore, prepare run, progress, summary)<br>src-tauri/core/src/cache.rs with its commands<br>src/settings/cards/offline/**<br>Declared edit to session 5's files: src/pages/** only to swap in the disk PageStore and add the "Saved copy from" label |
| 7 | src/quran/** (loader, index, juz map, view, paginator, bookmark)<br>bundling of data/** and data/TANZIL_NOTICE.txt as app resources (tauri.conf.json resources entry and a Vite static copy)<br>Declared edit to session 3's files: src/audience/render/** only the quran kind renderer (replace the placeholder)<br>Declared edit to session 2's files: src/settings/cards/about/** only to add the credit rows and "View notice" |
| 8 | src/sunnah/** (view, stylesheet builder, offline and failure states)<br>src/screenshot/** (overlay, selection, crop, clipboard)<br>src-tauri/src/sunnah.rs and src-tauri/src/screenshot.rs |
| 9 | src/updates/** (check, version compare, banner, About rows)<br>src-tauri updater configuration, single-instance guard, close handling<br>Declared edit to session 1's files: .github/workflows/** to finish build-windows.yml and add a release job<br>Declared edit to session 2's files: src/settings/cards/about/** only to add the version, "Check for updates" and update setting rows<br>docs/RELEASE.md (how to cut a release, how to create the updater key, step by step for a beginner)<br>docs/DEV-MAC.md (run in development mode and make a local macOS build: one command per step, what it does, expected output; this closes US-048-AC1) |

Shared extension points (Tauri command registration and core-crate lines confirmed by Alfian, 3 December 2026) (created by session 1, appended to by later sessions, never restructured): `src/app/routes.ts`, `src/settings/registry.ts`, `src/platform/**`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/**`, `src-tauri/build.rs` (append command names only), `src-tauri/permissions/autogenerated/**` (generated for your commands only), `src-tauri/core/Cargo.toml` (your dependency lines only), `src-tauri/core/src/lib.rs` (your `pub mod` lines only), `src/log/errors.ts` (append your error codes and sentences only; orchestrator ruling A, 3 December 2026, pending Alfian), new real-window test files `src-tauri/tests/us_<nnn>_<slug>.rs` with a `[[test]]` entry appended to `src-tauri/Cargo.toml` (orchestrator ruling B, same date, pending Alfian), `src/app/shell/ShellApp.tsx` (append the import and mount element for your own runtime component only; orchestrator ruling C, same date, pending Alfian), the minimal edit in another session's file that a criterion moved to you (see "Criteria that moved between sessions") needs, named in the PR (orchestrator ruling D1, same date, pending Alfian), earlier sessions' `tests/unit/helpers/**` and `tests/contract/pages/**` only to keep their existing tests green with no assertion change (orchestrator ruling D2, same date, pending Alfian), a new `src-tauri/src/<name>.rs` holding only your own Tauri commands (orchestrator ruling E1, same date, pending Alfian), waits or synchronisation added to an earlier session's test file to fix a proven timing race, with no assertion, expectation or fixture changed (orchestrator ruling E2, same date, pending Alfian), narrowing an earlier test's assertion that is stricter than the PRD's exact wording, to that wording only (orchestrator ruling F, same date, pending Alfian), the minimal fix in an earlier session's source file for a defect that blocks your criterion on the real runtime, shown red first in a real-window test (orchestrator ruling G, same date, pending Alfian), the seed config keys named in your brief's decided forks (orchestrator ruling H, same date, pending Alfian), running a test that builds a separate cargo project outside the parallel Vitest pool, through a minimal `vitest.config.ts` change, still inside `npm test` and CI with its assertion unchanged (orchestrator ruling I, 4 December 2026, pending Alfian), `package.json`, lockfiles, `Cargo.toml`, `tests/contract/**`, `tests/fixtures/**`, `docs/TARGETS.md`, `docs/PLATFORM.md`, `NOTES.md`, `docs/MANUAL-CHECKS.md`.

Declared edits to an earlier session's files (the only ones allowed):

| Session | Edits | Owned by | For |
|---|---|---|---|
| 3 | `src/app/shell/**` | 2 | Mount control bar, preview, status, rail Present/Black |
| 3 | `src/audience/main.tsx` | 1 | Mount the renderer, request state on load |
| 6 | `src/pages/**` | 5 | Swap in the disk PageStore, "Saved copy from" label |
| 7 | `src/audience/render/**` | 3 | The quran renderer |
| 7 | `src/settings/cards/about/**` | 2 | Credit rows, View notice |
| 9 | `src/settings/cards/about/**` | 2 | Version, update rows |
| 9 | `.github/workflows/**` | 1 | Finish the Windows build, add the release job |

## One owner for every shared value

| Value | Owner | Used by |
|---|---|---|
| Presenting state and its transitions | Session 3, `src/presenting/` | Every content session |
| Zoom and scroll limits and steps | Session 3, `src/presenting/limits.ts` | Sessions 5, 7 |
| Key routing (live vs host) | Session 3 | Sessions 5, 7, 8 |
| Slide viewer | Session 5, `src/slides/` | Web slides and PDFs |
| Sanitiser | Session 5 | Host and audience |
| PageStore interface | Session 5 (memory), session 6 (disk) | Pages, Prepare for offline |
| Placement function | Session 4 | Audience window, Settings |
| Juz map, surah names | Session 7, read from `data/quran-data.xml` | Quran view, bookmark |
| App version | Session 9, one source value | Installer, About card, update feed |
| Seed resource tree | Session 2, one file | Navigation, Settings |

## Checks run on this plan

Buildability review (9 questions):

1. Screens buildable under the access rules: clean. The only boundary is the three web surfaces; the Sunnah surface gets no app API (session 8).
2. Everything a story writes has a creator: one defect found and fixed. Pages (session 5) depended on a cache that session 6 builds. Fix: session 5 builds a `PageStore` interface with an in-memory implementation; session 6 adds the disk one.
3. Every criterion observable from a session: 25 criteria need real hardware and are marked `[manual]`. `US-044-AC1` (the installer file) is observed from the Windows build run in GitHub Actions at the build point, not inside a session.
4. General rule against specific story: one seam found and written into session 4's prompt. Closing the fallback window acts as Stop, but the app moving or closing the audience window because a display changed must not.
5. Which clock: all shown dates are stored timestamps read through an injectable clock. No rule depends on "now". Clean.
6. Transactional writes: config (session 2), PDF copy then record (session 5), cache items (session 6). Each session has the Rust core file in scope. Clean.
7. Who scaffolds: session 1.
8. Navigation and registries: session 2 owns the rail; sessions add routes and Settings cards through two registries. Clean.
9. Derived values defined once: see the table above.

Coherence check (seams between sessions):

- Unassigned responsibilities: `docs/PLATFORM.md` and `docs/TARGETS.md` had no owner. Assigned to session 1. `docs/DEV-MAC.md` (for `US-048-AC1`) assigned to session 9.
- Standing rules against session scope: CLAUDE.md says no `@tauri-apps` import outside `src/platform/`. Every session's native work goes through the bridge. Clean.
- Interface handoffs: listed in "One owner for every shared value".
- Environment: the app needs no environment variables. CI needs two optional secrets for update signing (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), created by Alfian at the build point. A build without them still succeeds.
- Ordering: no session depends on a later one after the two fixes above.

## What the sandbox cannot do

Cloud sessions run on Linux with no display. They cannot open the app window, WebView2, a second monitor or an installer. Session 1 records exactly what the sandbox can run in `NOTES.md`. Anything it cannot run is either checked by CI on the pull request ("pending CI") or is `[manual]`.

## After the last session

1. Build point (PRD 9.5): the orchestrator triggers one Windows build and writes `BUILD-POINT.md`.
2. Alfian works through `docs/MANUAL-CHECKS.md` on his Mac, then on a Windows laptop. One pass, one batched punch list.
3. The punch list is grouped into two or three fresh, scoped fix sessions. Not patched in one long conversation.
4. Before the first tagged release: create the updater key (`docs/RELEASE.md`).

## Tablet displays phase (added 12 December 2026)

PRD area K, US-050 to US-057: 58 criteria, 53 automated and 5 `[manual]`, each assigned to exactly one session. Run by `prompts/RUN-TABLETS.md` to the tablet point (PRD 9.6).

| # | Scope | Stories | Criteria (auto / manual) | Model | Prompt |
|---|---|---|---|---|---|
| 26 | Tablet server, live stream and images | US-050, US-051, US-056-AC1, US-056-AC2 | 21 / 1 | Opus | `prompts/S26-tablet-server.md` |
| 27 | Tablet page | US-052 | 14 / 2 | Sonnet | `prompts/S27-tablet-page.md` |
| 28 | Settings card with QR code, name address, tablets-only presenting, setup guide | US-053, US-054, US-055, US-056 (AC3 to AC5), US-057 | 18 / 2 | Opus | `prompts/S28-tablet-settings.md` |

Model reasons: 26 opens a network port in the app and everything later depends on it. 27 is one page built on an existing renderer against a clear spec. 28 changes the Send rule and migrates the config across files other sessions own.

Why serial: 27 and 28 own different files, but both append to `NOTES.md`, `docs/MANUAL-CHECKS.md` and `docs/TARGETS.md`, both test against session 26's fixture server, and US-054-AC4 needs the page from 27. Two sessions at once would also need two full Rust build trees in one sandbox. Expected saving from a parallel run: under an hour, unattended.

File ownership (new paths):

| Session | Owns |
|---|---|
| 26 | src-tauri/core/src/remote/**, the fixture program in the core crate, src-tauri/src/remote.rs, the bridge's remote methods, the `remote.html` shell, the `remote` build input, the Playwright fixture server entry, the three `REMOTE-` codes |
| 27 | src/remote/**, src/platform/remote.ts, remote.html; declared edit to src/audience/render/** (sizes follow the stage, output unchanged) |
| 28 | src/settings/cards/tablets/**, docs/TABLETS.md; declared edits to src/config/** (`remote` key, one migration step) and src/presenting/** (Send rule and one status string) |

One owner for every shared value:

| Value | Owner | Used by |
|---|---|---|
| Routes, remote view shape, server limits, policy text | Session 26, src-tauri/core/src/remote/ | Sessions 27, 28 |
| Remote status shape and bridge methods | Session 26, src/platform/ | Session 28 |
| Fixture server and its control port | Session 26 | Sessions 27, 28 (tests) |
| Stage scaling, retry and mark timings | Session 27, src/remote/ | Session 28 (US-054-AC4 test) |
| Name announcement and the name rule | Session 26 | Session 28 (card) |
| `remote` config key, default port and name | Session 28, src/config/ | Card, start-up |
| Reference size | Session 3, src/presenting/limits.ts (unchanged) | Quran paging, tablet page |

Checks run on this plan:

- Every criterion observable from a session: yes, except the 5 `[manual]` ones (Windows firewall, real-tablet delay, five tablets for an hour, a volunteer following the guide, a real name lookup from a tablet).
- Everything a story reads has a creator: the bridge methods and status that 28 needs are built by 26; the page that US-054-AC4 tests is built by 27.
- General rule against specific story: US-028-AC8 (no screen, no Send) against US-054-AC1 (tablets only). Resolved in the PRD: US-028-AC8 now defers to US-054-AC1 while tablet displays are running; 28 must leave every existing US-028 test unmodified.
- Standing rule against scope: the audience bridge stays read-only (27's bridge sends nothing); `@tauri-apps` stays inside src/platform; the tablet page imports none.
- Sandbox: no tablet, no Windows firewall, WebKit and the pinned Chromium may be missing (then "pending CI").
- External setup: none. No secret, no account, no key. Nothing for Alfian to create before the run.
- CI cost: three pull requests, one Linux run each, free (public repo). No Windows or macOS build is triggered.

