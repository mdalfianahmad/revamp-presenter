# Session 5: Resource pages, sanitiser, slide viewer and PDFs

Model: **Opus (the top model offered)**. It renders HTML fetched from the internet inside the app. The sanitiser and content security policy are a security boundary. Set the model before pasting. Do not switch model mid-session.

Branch: `session/5-pages-pdf`. Base: current `main`.

Paste everything below this line as the first message of a fresh session.

```text
SESSION 5 OF 9: RESOURCE PAGES, SANITISER, SLIDE VIEWER AND PDFS

You are building one part of Revamp Presenter. CLAUDE.md is loaded automatically and its rules apply. Nobody is available to answer questions during this session (PRD 9.5). Do not ask. Decide by the rule in CLAUDE.md and record it.

WORKFLOW
1. PREFLIGHT: confirm `git log -1` on your branch base equals origin/main. Run `sha256sum -c data/SHA256SUMS`. Read NOTES.md and SPIKES.md.
2. READ: in PRD.md, read "Story index", "Shared contracts", and only these areas of section 10: C. Resource pages, D. PDF slides. Read PRD 5.4 (UI deltas) if you build any screen. Open design/Main.dc.html or design/Audience.dc.html only for the screens you build, and only the relevant parts. Do not read the whole PRD.
3. PLAN: write a short plan (stories in order, files to create, test list per story) at the top of your NOTES.md session block. Do not wait for approval. Start.
4. CODE: strict TDD. For each criterion: write the test named with its ID, run it, see it fail, write the code, see it pass. One commit per story, message starting with the story ID. Targeted tests while iterating.
5. SELF-REVIEW: re-read your full diff against the non-negotiables and every criterion in scope. Fix what you find.
6. COMPLETION GATE: work the gate below item by item with evidence.
7. PR: push the branch and open a pull request to main whose description is the gate report, then a table: criterion ID | test | file:line, then "Criteria in scope not closed", then "Decisions for Alfian". Do NOT merge. If `gh pr create` is refused, use `gh api` (REST).

SCOPE
Stories: US-011, US-012, US-013, US-014, US-015, US-016, US-017, US-018.
Not yours, even though they belong to those stories (another session closes them): US-014-AC5.
Also yours, from other stories: US-009-AC5.
That is 43 criteria: 41 automated, 2 `[manual]`.
Automated criteria you must close: US-011-AC1, US-011-AC2, US-011-AC3, US-011-AC4, US-011-AC5, US-011-AC6, US-011-AC7, US-012-AC1, US-012-AC2, US-012-AC3, US-012-AC4, US-012-AC5, US-012-AC6, US-013-AC1, US-013-AC2, US-013-AC3, US-013-AC4, US-013-AC5, US-014-AC1, US-014-AC2, US-014-AC3, US-014-AC4, US-015-AC1, US-015-AC2, US-015-AC3, US-015-AC4, US-015-AC5, US-016-AC1, US-016-AC2, US-016-AC3, US-016-AC4, US-017-AC1, US-017-AC2, US-017-AC3, US-017-AC4, US-017-AC5, US-018-AC1, US-018-AC2, US-018-AC3, US-018-AC4, US-009-AC5.
`[manual]` criteria (do not test, do not mark passed; build what they need and write their steps into docs/MANUAL-CHECKS.md if missing): US-016-AC5, US-017-AC6.
Nothing else. Do not start work that belongs to another session, even if it looks quick.

These views call SendToScreen from src/presenting (session 3) and register host key handlers with its key router. Import the limits from src/presenting/limits.ts.

FILE SCOPE
You own (create and change freely):
- src/pages/** (fetch through the bridge, extractor, sanitiser, PageStore interface with an in-memory implementation)
- src/slides/** (the one slide viewer used by web slides and PDFs)
- src/text/** (text view)
- src/pdf/** (pdf.js loader, PDF view)
- src-tauri/src/fetch.rs (HTTP GET, http/https only, 15 s timeout) and src-tauri/core/src/pdf_store.rs with its command
- src/settings/cards/pdf/**
- content security policy in src-tauri/tauri.conf.json and the two html entry files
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
- Fetching happens on the native side through the bridge. If the page code calls fetch() on a revamp.sg or squarespace URL for page content, stop.
- Never render unsanitised HTML. One sanitiser module, used by host and audience. Test it with the hostile fixture in US-014-AC2 and assert the sentinel stays unset.
- Only http and https are fetched (US-011-AC6).
- Extraction is tested against saved fixtures (tests/fixtures from spike (a)), never the live site.
- The slide viewer is one component. The PDF view reuses it. Do not write a second viewer.
- pdf.js: use the legacy build and bundle its worker. Extend the contract test first (already red/green from session 1; re-run it against your loader).
- A picked PDF is copied, then the slot is recorded (US-016-AC2). Record-then-copy is wrong.
- Build PageStore as an interface. Session 6 adds the disk implementation. Do not write cache files here.

FORKS ALREADY DECIDED (do not reopen)
- Use the result of spike (a): `?format=json` if it was proven, else HTML parsing. If the fixtures are missing because the sandbox could not reach revamp.sg, build against a hand-made fixture that mirrors the documented structure (9 slide images, each twice) and record the gap for Alfian.
- Sanitiser library: DOMPurify unless its contract test fails in WebKit.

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

[ ] 2. Every automated criterion in scope has a test naming its ID (41 criteria)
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
        Evidence: name each one and why. The 2 `[manual]` criteria in scope belong here as "manual, unverified". A silently dropped criterion is the worst outcome of a session.

[ ] 15. Deviations from the PRD and decisions taken
        Evidence: anything built differently than specified, and every line you added to NOTES.md "Decisions for Alfian". An empty list is valid.

[ ] 16. Handoff written
        Evidence: the block you appended to NOTES.md "Session log"

Final line of your report, exactly one of:
VERDICT: 16/16. Session complete. PR: <link>
VERDICT: <n>/16. NOT DONE. Failed: <items>. Draft PR: <link>
```
