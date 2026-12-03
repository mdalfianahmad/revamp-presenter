# Session 9: Installer, update check, quit handling and release

Model: **Opus (the top model offered)**. Release pipeline, update signing and data survival are hard to reverse once a version is on a laptop. Set the model before pasting. Do not switch model mid-session.

Branch: `session/9-lifecycle-updates`. Base: current `main`.

Paste everything below this line as the first message of a fresh session.

```text
SESSION 9 OF 9: INSTALLER, UPDATE CHECK, QUIT HANDLING AND RELEASE

You are building one part of Revamp Presenter. CLAUDE.md is loaded automatically and its rules apply. Nobody is available to answer questions during this session (PRD 9.5). Do not ask. Decide by the rule in CLAUDE.md and record it.

WORKFLOW
1. PREFLIGHT: confirm `git log -1` on your branch base equals origin/main. Run `sha256sum -c data/SHA256SUMS`. Read NOTES.md and SPIKES.md.
2. READ: in PRD.md, read "Story index", "Shared contracts", and only these areas of section 10: J. Lifecycle and updates. Read PRD 5.4 (UI deltas) if you build any screen. Open design/Main.dc.html or design/Audience.dc.html only for the screens you build, and only the relevant parts. Do not read the whole PRD.
3. PLAN: write a short plan (stories in order, files to create, test list per story) at the top of your NOTES.md session block. Do not wait for approval. Start.
4. CODE: strict TDD. For each criterion: write the test named with its ID, run it, see it fail, write the code, see it pass. One commit per story, message starting with the story ID. Targeted tests while iterating.
5. SELF-REVIEW: re-read your full diff against the non-negotiables and every criterion in scope. Fix what you find.
6. COMPLETION GATE: work the gate below item by item with evidence.
7. PR: push the branch and open a pull request to main whose description is the gate report, then a table: criterion ID | test | file:line, then "Criteria in scope not closed", then "Decisions for Alfian". Do NOT merge. If `gh pr create` is refused, use `gh api` (REST).

SCOPE
Stories: US-044, US-045, US-046, US-047, US-048.
That is 31 criteria: 23 automated, 8 `[manual]`.
Automated criteria you must close: US-044-AC1, US-044-AC2, US-044-AC3, US-045-AC1, US-045-AC2, US-045-AC3, US-045-AC4, US-045-AC5, US-045-AC6, US-045-AC7, US-045-AC8, US-045-AC9, US-046-AC1, US-046-AC2, US-046-AC3, US-046-AC4, US-046-AC7, US-047-AC1, US-047-AC2, US-047-AC4, US-047-AC6, US-048-AC1, US-048-AC2.
`[manual]` criteria (do not test, do not mark passed; build what they need and write their steps into docs/MANUAL-CHECKS.md if missing): US-044-AC4, US-044-AC5, US-044-AC6, US-046-AC5, US-046-AC6, US-047-AC3, US-047-AC5, US-048-AC3.
Nothing else. Do not start work that belongs to another session, even if it looks quick.

FILE SCOPE
You own (create and change freely):
- src/updates/** (check, version compare, banner, About rows)
- src-tauri updater configuration, single-instance guard, close handling
- Declared edit to session 1's files: .github/workflows/** to finish build-windows.yml and add a release job
- Declared edit to session 2's files: src/settings/cards/about/** only to add the version, "Check for updates" and update setting rows
- docs/RELEASE.md (how to cut a release, how to create the updater key, step by step for a beginner)
- docs/DEV-MAC.md (run in development mode and make a local macOS build: one command per step, what it does, expected output; this closes US-048-AC1)
- tests/** for your own criteria
Shared extension points (append only; do not restructure, rename or reformat):
- src/app/routes.ts (add your route lines only)
- src/settings/registry.ts (add your card line only)
- src/platform/** (add methods to the bridge, its in-memory implementation and its Tauri implementation; change no existing method)
- src-tauri/src/lib.rs, src-tauri/tauri.conf.json, src-tauri/capabilities/** (register your commands and permissions only)
- package.json, package-lock.json, src-tauri/Cargo.toml, Cargo.lock (your dependencies only)
- tests/contract/**, docs/TARGETS.md, docs/PLATFORM.md (when you add a dependency, a browser/OS API or an OS-specific file)
- tests/fixtures/** (add, never change existing)
- NOTES.md, docs/MANUAL-CHECKS.md (append)
Read-only for you: PRD.md, CLAUDE.md, SESSIONS.md, prompts/**, data/**, assets/logos/**, design/**, scripts/coverage_check.py, and every source file owned by another session. If a file owned by another session has a defect that blocks you, do not fix it: record it in NOTES.md and report it under gate item 14.

NON-NEGOTIABLES
- No secret in the repo, logs or workflow output. The updater private key is read only from the Actions secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. You do not create it. If you are about to generate or print a key, stop.
- A build with the secret absent must still succeed and produce an installer (no update signature). Test the workflow logic for both cases by parsing the workflow file.
- The version has one source. US-044-AC2 bumps it in a temporary copy. Never hard-code the current version in a test.
- Version comparison is numeric per part: 0.10.0 is higher than 0.9.0. Tests use the fixture feeds named in US-045-AC9.
- A failed or slow update check is silent (US-045-AC4). No dialog, no banner.
- Install is disabled while live or black (US-046-AC1).
- Presenting state is never written to disk (US-047-AC6).
- Use the updater configuration recorded for spike (f). The feed URL is https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json and comes from config, not a literal in a component.
- Do not create a tag, a GitHub Release, or run the release job. Write the workflow; the orchestrator triggers the plain Windows build.

FORKS ALREADY DECIDED (do not reopen)
- The public key in the app config: leave the documented placeholder value and make the updater treat an unset key as "updates not configured" (the check reports UPDATE-CHECK, the app works). docs/RELEASE.md tells Alfian how to set it.
- Installer option names (per-user install, WebView2 bootstrapper): confirm against current Tauri 2 documentation and record them in docs/RELEASE.md.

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

[ ] 2. Every automated criterion in scope has a test naming its ID (23 criteria)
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
        Evidence: name each one and why. The 8 `[manual]` criteria in scope belong here as "manual, unverified". A silently dropped criterion is the worst outcome of a session.

[ ] 15. Deviations from the PRD and decisions taken
        Evidence: anything built differently than specified, and every line you added to NOTES.md "Decisions for Alfian". An empty list is valid.

[ ] 16. Handoff written
        Evidence: the block you appended to NOTES.md "Session log"

Final line of your report, exactly one of:
VERDICT: 16/16. Session complete. PR: <link>
VERDICT: <n>/16. NOT DONE. Failed: <items>. Draft PR: <link>
```
