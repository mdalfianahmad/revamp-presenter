# Session 7: Quran view, paging, bookmark and credits

Model: **Opus (the top model offered)**. The text must never be altered. The paginator is the hardest logic in the app and the integrity tests are the ones that matter most to the user. Set the model before pasting. Do not switch model mid-session.

Branch: `session/7-quran`. Base: current `main`.

Paste everything below this line as the first message of a fresh session.

```text
SESSION 7 OF 9: QURAN VIEW, PAGING, BOOKMARK AND CREDITS

You are building one part of Revamp Presenter. CLAUDE.md is loaded automatically and its rules apply. Nobody is available to answer questions during this session (PRD 9.5). Do not ask. Decide by the rule in CLAUDE.md and record it.

WORKFLOW
1. PREFLIGHT: confirm `git log -1` on your branch base equals origin/main. Run `sha256sum -c data/SHA256SUMS`. Read NOTES.md and SPIKES.md.
2. READ: in PRD.md, read "Story index", "Shared contracts", and only these areas of section 10: E. Quran. Read PRD 5.4 (UI deltas) if you build any screen. Open design/Main.dc.html or design/Audience.dc.html only for the screens you build, and only the relevant parts. Do not read the whole PRD.
3. PLAN: write a short plan (stories in order, files to create, test list per story) at the top of your NOTES.md session block. Do not wait for approval. Start.
4. CODE: strict TDD. For each criterion: write the test named with its ID, run it, see it fail, write the code, see it pass. One commit per story, message starting with the story ID. Targeted tests while iterating.
5. SELF-REVIEW: re-read your full diff against the non-negotiables and every criterion in scope. Fix what you find.
6. COMPLETION GATE: work the gate below item by item with evidence.
7. PR: push the branch and open a pull request to main whose description is the gate report, then a table: criterion ID | test | file:line, then "Criteria in scope not closed", then "Decisions for Alfian". Do NOT merge. If `gh pr create` is refused, use `gh api` (REST).

SCOPE
Stories: US-019, US-020, US-021, US-022, US-023, US-024, US-025, US-026, US-027.
Also yours, from other stories: US-033-AC3.
That is 54 criteria: 53 automated, 1 `[manual]`.
Automated criteria you must close: US-019-AC1, US-019-AC2, US-019-AC3, US-019-AC4, US-019-AC5, US-019-AC6, US-019-AC7, US-020-AC1, US-020-AC2, US-020-AC3, US-020-AC4, US-020-AC5, US-020-AC6, US-021-AC1, US-021-AC2, US-021-AC3, US-021-AC4, US-021-AC5, US-021-AC6, US-022-AC1, US-022-AC2, US-022-AC3, US-022-AC4, US-022-AC5, US-022-AC6, US-023-AC1, US-023-AC2, US-023-AC3, US-023-AC4, US-023-AC5, US-024-AC1, US-024-AC2, US-024-AC3, US-024-AC4, US-024-AC5, US-024-AC6, US-025-AC1, US-025-AC2, US-025-AC3, US-025-AC4, US-025-AC5, US-025-AC6, US-025-AC7, US-026-AC1, US-026-AC2, US-026-AC3, US-026-AC4, US-026-AC5, US-027-AC1, US-027-AC2, US-027-AC3, US-027-AC4, US-033-AC3.
`[manual]` criteria (do not test, do not mark passed; build what they need and write their steps into docs/MANUAL-CHECKS.md if missing): US-025-AC8.
Nothing else. Do not start work that belongs to another session, even if it looks quick.

Sending uses SendToScreen and the `quran` kind from session 3. Zoom limits come from src/presenting/limits.ts.

FILE SCOPE
You own (create and change freely):
- src/quran/** (loader, index, juz map, view, paginator, bookmark)
- bundling of data/** and data/TANZIL_NOTICE.txt as app resources (tauri.conf.json resources entry and a Vite static copy)
- Declared edit to session 3's files: src/audience/render/** only the quran kind renderer (replace the placeholder)
- Declared edit to session 2's files: src/settings/cards/about/** only to add the credit rows and "View notice"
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
- Never alter Arabic or translation text. No trim, replace, normalize, regex rewrite, or re-typed string. Display exactly what the file holds. If you are about to transform a verse string, stop.
- The app reads Arabic from the CSV column `arabic_tanzil_uthmani` and English from data/en.sahih.txt. The other three text columns of the CSV are never displayed (US-019-AC6).
- Juz start points and surah names come from data/quran-data.xml. No start point or surah name as a literal in code (US-021-AC3). Test expectations may use the four fixed values named in US-021-AC2.
- The basmalah line is the first four space-separated words of the stored verse 1, shown separately. No shared basmalah constant (US-024-AC3). The join test in US-024-AC2 runs for all 112 surahs.
- A split verse (US-025-AC5) is split only at a space, and US-025-AC6 proves nothing is lost: run it for at least surahs 2, 18, 36 and 67.
- Pagination is measured in a real engine: Playwright WebKit and Chromium at the four sizes in US-025-AC1, with the bundled font loaded.
- Do not write to anything under data/. Parse the CSV with a real CSV parser (cells contain commas and quotes).
- Hash test US-019-AC1 reads data/SHA256SUMS.

FORKS ALREADY DECIDED (do not reopen)
- Paginator approach: measure verse blocks in a hidden container at the audience size, then pack greedily. Chunk the work so no task blocks input over 200 ms (US-025-AC7).
- Surah name display: `tname` from the metadata, with the Arabic `name` beside it.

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

[ ] 2. Every automated criterion in scope has a test naming its ID (53 criteria)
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
        Evidence: name each one and why. The 1 `[manual]` criteria in scope belong here as "manual, unverified". A silently dropped criterion is the worst outcome of a session.

[ ] 15. Deviations from the PRD and decisions taken
        Evidence: anything built differently than specified, and every line you added to NOTES.md "Decisions for Alfian". An empty list is valid.

[ ] 16. Handoff written
        Evidence: the block you appended to NOTES.md "Session log"

Final line of your report, exactly one of:
VERDICT: 16/16. Session complete. PR: <link>
VERDICT: <n>/16. NOT DONE. Failed: <items>. Draft PR: <link>
```
