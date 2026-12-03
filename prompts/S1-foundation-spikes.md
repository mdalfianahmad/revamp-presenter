# Session 1: Foundation, harness, CI and spikes

Model: **Opus (the top model offered)**. Everything later inherits this scaffold, the bridge and the test harness. Errors here compound through eight sessions. Set the model before pasting. Do not switch model mid-session.

Branch: `session/1-foundation-spikes`. Base: current `main`.

Paste everything below this line as the first message of a fresh session.

```text
SESSION 1 OF 9: FOUNDATION, HARNESS, CI AND SPIKES

You are building one part of Revamp Presenter. CLAUDE.md is loaded automatically and its rules apply. Nobody is available to answer questions during this session (PRD 9.5). Do not ask. Decide by the rule in CLAUDE.md and record it.

WORKFLOW
1. PREFLIGHT: confirm `git log -1` on your branch base equals origin/main. Run `sha256sum -c data/SHA256SUMS`. Read NOTES.md.
2. READ: in PRD.md, read "Story index", "Shared contracts", and only these areas of section 10: A. Foundation. Read PRD 5.4 (UI deltas) if you build any screen. Open design/Main.dc.html or design/Audience.dc.html only for the screens you build, and only the relevant parts. Do not read the whole PRD.
3. PLAN: write a short plan (stories in order, files to create, test list per story) at the top of your NOTES.md session block. Do not wait for approval. Start.
4. CODE: strict TDD. For each criterion: write the test named with its ID, run it, see it fail, write the code, see it pass. One commit per story, message starting with the story ID. Targeted tests while iterating.
5. SELF-REVIEW: re-read your full diff against the non-negotiables and every criterion in scope. Fix what you find.
6. COMPLETION GATE: work the gate below item by item with evidence.
7. PR: push the branch and open a pull request to main whose description is the gate report, then a table: criterion ID | test | file:line, then "Criteria in scope not closed", then "Decisions for Alfian". Do NOT merge. If `gh pr create` is refused, use `gh api` (REST).

SCOPE
Stories: US-001, US-004, US-005, US-006.
Not yours, even though they belong to those stories (another session closes them): US-001-AC4.
That is 23 criteria: 18 automated, 5 `[manual]`.
Automated criteria you must close: US-001-AC1, US-001-AC2, US-001-AC3, US-004-AC1, US-004-AC2, US-004-AC3, US-004-AC4, US-004-AC5, US-004-AC6, US-005-AC3, US-005-AC4, US-005-AC5, US-006-AC1, US-006-AC2, US-006-AC3, US-006-AC4, US-006-AC5, US-006-AC6.
`[manual]` criteria (do not test, do not mark passed; build what they need and write their steps into docs/MANUAL-CHECKS.md if missing): US-001-AC5, US-001-AC6, US-005-AC1, US-005-AC2, US-005-AC6.
Nothing else. Do not start work that belongs to another session, even if it looks quick.

This session creates the scaffold. Run the framework's own project generator rather than hand-writing boilerplate. Set the app identifier to `sg.revamp.presenter` and the product name to "Revamp Presenter".

FILE SCOPE
You own (create and change freely):
- package.json, package-lock.json, tsconfig*.json, vite.config.ts, vitest.config.ts, playwright.config.ts, eslint config, index.html, audience.html
- src-tauri/** (scaffold: Cargo.toml, tauri.conf.json, capabilities, src/main.rs, src/lib.rs, icons) and src-tauri/core/** (pure crate, empty modules)
- src/platform/** (bridge interface, in-memory implementation, Tauri implementation)
- src/host/main.tsx and src/audience/main.tsx (entry pages and minimal shells only)
- src/styles/** (tokens from the design, bundled font files and @font-face)
- src/app/routes.ts and src/settings/registry.ts (empty registries with the append convention documented in a header comment)
- tests/** (harness, setup, contract suite, fixtures)
- .github/workflows/** (test.yml, build-windows.yml, build-macos.yml)
- docs/TARGETS.md, docs/PLATFORM.md, SPIKES.md, spikes/** (throwaway spike code, excluded from the bundle)
- tests/** for your own criteria
- NOTES.md, docs/MANUAL-CHECKS.md (append)
Read-only for you: PRD.md, CLAUDE.md, SESSIONS.md, prompts/**, data/**, assets/logos/**, design/**, scripts/coverage_check.py, and every source file owned by another session. If a file owned by another session has a defect that blocks you, do not fix it: record it in NOTES.md and report it under gate item 14.

NON-NEGOTIABLES
- The harness must be able to fail: US-004-AC5 is not optional. Record the red output.
- Fonts are bundled files (use @fontsource packages or files committed under src/styles/fonts). If any request goes to fonts.googleapis.com or fonts.gstatic.com, stop and fix.
- The audience page must have no path to change state. If you add an event handler in src/audience/** that calls a state-changing bridge method, stop.
- Spikes produce written results and test scripts, not features. Spike code stays in spikes/** and is not imported by src/**.
- US-004-AC6 is closed by a repo test: every runtime dependency in package.json and Cargo.toml must be listed in docs/TARGETS.md with its contract test, so a later session that adds one without a contract test goes red.
- US-005-AC5 is closed by a repo test: every SPIKES.md entry has a "Conflicts with brief" line ("none" or the decision), and any conflict also appears in NOTES.md "Decisions for Alfian".
- Workflows: PRs run Linux tests only. The Windows build runs only on a v*.*.* tag or a manual run. Never write a skip-CI marker anywhere.
- First task of the session: find out what this sandbox can do. Can it run Playwright WebKit and Chromium? Can it `cargo check` the Tauri crate? Can it fetch https://www.revamp.sg and https://sunnah.com? Write the answers in NOTES.md under "Sandbox facts". Later sessions rely on them.

FORKS ALREADY DECIDED (do not reopen)
- React state library: none unless the reducer in session 3 needs one. Do not add one now.
- If the sandbox cannot install Playwright browsers, wire the contract suite to run in test.yml and mark gate items 7 to 9 "pending CI".
- Spike (b) Sunnah surface: candidate is a second webview positioned over the Sunnah view area with injected CSS. Fallback is a separate small always-on-top window owned by the host. Record which is chosen and which feature flags it needs.
- Spike (f) updater: confirm the plugin name, the config keys and the `latest.json` shape against the current Tauri 2 documentation, not from memory. Record the exact keys in SPIKES.md.

FAIL, DO NOT DECIDE
End the session as NOT DONE, with the reason, if finishing would require any of: changing a file under data/ or assets/logos/; creating, reading or printing a secret; dropping a criterion or building against its wording; editing PRD.md or CLAUDE.md; a dependency whose contract test fails in WebKit or Chromium with no alternative.

VERIFICATION
Dot reporters only. Full suite, production build, lint and typecheck exactly once, before the gate. Expected CI on your PR: one Linux test run, about 8 minutes, free (public repo). Your PR must not trigger a Windows or macOS build.

COMPLETION GATE

You are NOT done when the code works. You are done when every item below is checked and you have reported the evidence for each.

Work through this list in order at the end of the session. For each item, report PASS with the evidence, or FAIL with what is missing. Do not summarize. Report item by item.

If ANY item fails: you are not done. Say so plainly, state which items failed, and stop. Do not open the PR as ready: open it as a draft so the work is not lost, and title it "NOT DONE". Do not describe the session as complete, finished or successful. A session that stops at 12 of 15 with an honest list is a good outcome. A session that claims 15 of 15 without evidence is a failure however good the code is.

Never mark an item PASS because it is probably fine, because it worked earlier, or because it is out of scope. "Out of scope" is a FAIL with a reason.

A `[manual]` criterion is never PASS. List it under item 14 as "manual, unverified" and make sure its steps are in docs/MANUAL-CHECKS.md.

If the sandbox cannot run a tool an item names (see NOTES.md "Sandbox facts"), report that item as "PENDING CI" and give the CI run on your PR as evidence once it finishes. Do not substitute a weaker check and call it PASS.

[ ] 1. Every story in scope implemented
       Evidence: each story ID and the files implementing it

[ ] 2. Every automated criterion in scope has a test naming its ID (18 criteria)
       Evidence: criterion ID -> test name -> file:line, for every one

[ ] 3. Coverage checksum run
       Evidence: paste the output of `python3 scripts/coverage_check.py PRD.md tests src src-tauri`
       Any uncovered automated criterion from this session's scope FAILS this item. Uncovered criteria of later sessions and `[manual]` criteria are expected: say so and move on.

[ ] 4. Every test asserts the criterion's actual requirement
       Evidence: one line per test stating what it asserts. A structural proxy for behaviour you cannot observe is not the criterion: report it as a proxy and leave this item FAIL.

[ ] 5. Negative and edge cases tested
       Evidence: for every validation, limit, failure message and denial in scope, the test proving the rejection path and that nothing changed

[ ] 6. Non-negotiables held
       Evidence: for each non-negotiable in this prompt, how the code satisfies it and where. If one was violated and repaired, say so.

[ ] 7. TDD followed
       Evidence: for three criteria of your choice, the failing test output from before the code existed

[ ] 8. Full suite green, run ONCE, now
       Evidence: commands and result lines for Vitest, Playwright (Chromium and WebKit) and `cargo test`. Compare the number of test files the runners report with the number on disk.

[ ] 9. Build, lint and typecheck clean
       Evidence: commands and results for the production web build, `tsc --noEmit`, the linter and `cargo check` (or PENDING CI)

[ ] 10. data/ and assets/logos/ untouched
        Evidence: `sha256sum -c data/SHA256SUMS` output

[ ] 11. Nothing outside this session's file scope was modified
        Evidence: list every file created or changed. Any file outside the declared scope FAILS this item. Report it. Do not revert silently and do not grant yourself an exception.

[ ] 12. No external resource created or changed, no secret handled
        Evidence: confirm no tag, release, secret, repository setting or third-party account was created or altered; list any setup step discovered, for docs/SETUP.md

[ ] 13. No unrequested scope
        Evidence: any change not traceable to a criterion in scope: name it and justify it, or remove it

[ ] 14. Criteria in scope NOT closed
        Evidence: name each one and why. The 5 `[manual]` criteria in scope belong here as "manual, unverified". A silently dropped criterion is the worst outcome of a session.

[ ] 15. Deviations from the PRD and decisions taken
        Evidence: anything built differently than specified, and every line you added to NOTES.md "Decisions for Alfian". An empty list is valid.

[ ] 16. Handoff written
        Evidence: the block you appended to NOTES.md "Session log"

Final line of your report, exactly one of:
VERDICT: 16/16. Session complete. PR: <link>
VERDICT: <n>/16. NOT DONE. Failed: <items>. Draft PR: <link>
```
