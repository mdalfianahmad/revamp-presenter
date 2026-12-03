# Revamp Presenter

## Stack (locked, do not relitigate)
Tauri 2 (Rust) + TypeScript + React + Vite. npm. Tests: Vitest (unit), Playwright with Chromium and WebKit against the production bundle (browser and contract tests), `cargo test` (Rust). Node 22.

## Files
- Requirements: `PRD.md`. Read "Story index" and "Shared contracts" in section 10, then only the area your brief names. Never the whole file.
- Visual spec: `design/Main.dc.html`, `design/Audience.dc.html`, plus the UI deltas in PRD 5.4. Do not redesign.
- Handoff: `NOTES.md` (read first, append last). Spike results: `SPIKES.md`. Coverage: `LEDGER.md`.
- `data/**` and `assets/logos/**` are read-only. Never edit, reformat, re-encode or regenerate them.

## Architecture rules
- Every Tauri or OS call goes through `src/platform/` (the bridge). No `@tauri-apps/*` import anywhere else. The bridge has an in-memory implementation; all headless tests use it.
- Rust stays thin. Pure logic lives in `src-tauri/core/` (no `tauri` dependency, so `cargo test -p core` runs anywhere).
- Presenting state is one pure reducer in `src/presenting/`. The audience page only renders state it is given.
- Arabic and translation strings are displayed exactly as stored (PRD "Text rule"). If you are about to call trim, replace, normalize or a regex on verse text, stop: that fails the session.
- No label, URL, selector or limit as a literal in a component. Read it from config or from the one module that owns it.
- Time comes from an injectable clock. No `Date.now()` in logic. Tests use fixed dates and fixture versions, never "today" or the current app version.
- Fetched HTML is untrusted: sanitise before render, never `dangerouslySetInnerHTML` on unsanitised input.

## Session rules
- Strict TDD: write the test, run it, show it fail, then write the code. Cover edge cases. One commit per story, message starts with the story ID.
- Test names carry the criterion ID verbatim: `test('US-012-AC2: next on last slide does nothing', ...)`. Rust: `fn us_002_ac2_...` plus a `// US-002-AC2` comment.
- Work on your own branch, never on `main`. First step: confirm the branch base equals current `main`.
- Targeted tests while iterating. Full suite, build, lint and typecheck once before the PR. Use dot reporters. Do not paste full logs.
- Before adding a runtime dependency or a browser/OS API: add its contract test in `tests/contract/` (WebKit and Chromium), see it red, then use it. Update `docs/TARGETS.md`.
- OS-specific code only in files listed in `docs/PLATFORM.md`.
- Sessions do not wait for Alfian (PRD 9.5). At a fork, choose the option closest to the PRD and cheapest to reverse, and record it in `NOTES.md` under "Decisions for Alfian". Never decide past: editing `data/**`, handling a secret, dropping or contradicting a criterion. Those are a failed session.
- A `[manual]` criterion is never marked passed by a session. Write its steps into `docs/MANUAL-CHECKS.md` if they are missing.
- No secrets in any file, log or output. Name the variable, never the value.
- Cloud sessions are Linux with no display. If a check needs a real window, a second monitor, WebView2 or the installed app, it is `[manual]`. If the sandbox cannot run a tool the gate names, report "pending CI" with the CI run as evidence. Never fake it.
- Open a PR. Do not merge your own PR.
