# Session 3: Presenting core: send, control bar, keyboard, audience renderer

Model: **Opus (the top model offered)**. This is the product's one hard guarantee: the audience sees only what was sent. It is the boundary every content session builds on. Set the model before pasting. Do not switch model mid-session.

Branch: `session/3-presenting-core`. Base: current `main`.

Paste everything below this line as the first message of a fresh session.

```text
SESSION 3 OF 9: PRESENTING CORE: SEND, CONTROL BAR, KEYBOARD, AUDIENCE RENDERER

You are building one part of Revamp Presenter. CLAUDE.md is loaded automatically and its rules apply. Nobody is available to answer questions during this session (PRD 9.5). Do not ask. Decide by the rule in CLAUDE.md and record it.

WORKFLOW
1. PREFLIGHT: confirm `git log -1` on your branch base equals origin/main. Run `sha256sum -c data/SHA256SUMS`. Read NOTES.md and SPIKES.md.
2. READ: in PRD.md, read "Story index", "Shared contracts", and only these areas of section 10: F. Presenting, plus US-049 from B. Navigation, plus US-041-AC7 from I. Settings and offline. Read PRD 5.4 (UI deltas) if you build any screen. Open design/Main.dc.html or design/Audience.dc.html only for the screens you build, and only the relevant parts. Do not read the whole PRD.
3. PLAN: write a short plan (stories in order, files to create, test list per story) at the top of your NOTES.md session block. Do not wait for approval. Start.
4. CODE: strict TDD. For each criterion: write the test named with its ID, run it, see it fail, write the code, see it pass. One commit per story, message starting with the story ID. Targeted tests while iterating.
5. SELF-REVIEW: re-read your full diff against the non-negotiables and every criterion in scope. Fix what you find.
6. COMPLETION GATE: work the gate below item by item with evidence.
7. PR: push the branch and open a pull request to main whose description is the gate report, then a table: criterion ID | test | file:line, then "Criteria in scope not closed", then "Decisions for Alfian". Do NOT merge. If `gh pr create` is refused, use `gh api` (REST).

SCOPE
Stories: US-028, US-029, US-030, US-031, US-032, US-033, US-049.
Not yours, even though they belong to those stories (another session closes them): US-028-AC1, US-028-AC7, US-033-AC3.
Also yours, from other stories: US-001-AC4, US-010-AC5, US-041-AC7.
That is 41 criteria: 40 automated, 1 `[manual]`.
Automated criteria you must close: US-028-AC2, US-028-AC3, US-028-AC4, US-028-AC5, US-028-AC6, US-028-AC8, US-029-AC1, US-029-AC2, US-029-AC3, US-029-AC4, US-029-AC5, US-029-AC6, US-030-AC1, US-030-AC2, US-030-AC3, US-030-AC4, US-030-AC5, US-030-AC6, US-030-AC7, US-031-AC1, US-031-AC2, US-031-AC3, US-031-AC4, US-031-AC5, US-032-AC1, US-032-AC2, US-032-AC3, US-032-AC4, US-033-AC1, US-033-AC2, US-033-AC4, US-033-AC5, US-033-AC6, US-049-AC1, US-049-AC2, US-049-AC3, US-049-AC4, US-001-AC4, US-010-AC5, US-041-AC7.
`[manual]` criteria (do not test, do not mark passed; build what they need and write their steps into docs/MANUAL-CHECKS.md if missing): US-033-AC7.
Nothing else. Do not start work that belongs to another session, even if it looks quick.

US-049 (host layout at 1024×600, 1280×800, 1920×1080) is closed here because the control bar and Send button are the last shared controls to land. Test it in Playwright at those three viewport sizes.

FILE SCOPE
You own (create and change freely):
- src/presenting/** (state types, reducer, limits.ts with every zoom and scroll limit and step, SendToScreen component, key router)
- src/audience/render/** (renderer for slides, pdf, text, image, idle, black; the quran kind renders a placeholder until session 7)
- src/host/controlbar/**, src/host/preview/**, status dot
- Declared edits to earlier sessions' files: src/app/shell/** (session 2) only to mount the control bar, preview, status and the rail Present/Black buttons; src/audience/main.tsx (session 1) only to mount the renderer and request state on load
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
- Live content is a snapshot. The reducer copies the payload at Send. If any audience render reads from a host view's state, stop.
- Menus, Settings, banners and errors can never be a live payload: the payload type is the five content kinds and nothing else.
- The six presenting keys never reach the host view while live with keyboard on, and always reach a focused text input (US-030-AC2, AC3). Test both.
- All zoom and scroll limits and steps are defined once in src/presenting/limits.ts. Sessions 5 and 7 import them.
- Test with fixture payloads for all five kinds. Do not build content views here.
- US-032-AC4: the preview renders from state. No window capture.

FORKS ALREADY DECIDED (do not reopen)
- How the two pages share state: the host page owns the reducer and broadcasts through the bridge; the audience page requests the full state when it loads (US-001-AC4). Keep that shape.
- Audience text column width and Quran placeholder are not specified beyond PRD US-033. Keep them minimal.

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

[ ] 2. Every automated criterion in scope has a test naming its ID (40 criteria)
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
