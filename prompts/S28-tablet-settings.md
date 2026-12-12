# Session 28: Tablet settings, tablets-only presenting and the setup guide

Model: **Opus**. It changes the Send rule in the presenting core and migrates the config file, across files other sessions own. Set the model before pasting. Do not switch model mid-session.

Branch: `session/28-tablet-settings`. Base: current `main`.

Paste everything below this line as the first message of a fresh session. (`prompts/RUN-TABLETS.md` does this for you.)

```text
SESSION 28 (TABLET DISPLAYS, 3 OF 3): TABLET SETTINGS, TABLETS-ONLY PRESENTING AND THE SETUP GUIDE

You are building one part of Revamp Presenter. CLAUDE.md is loaded automatically and its rules apply. Nobody is available to answer questions during this session (PRD 9.5 and 9.6). Do not ask. Do not use any tool that asks the user a question. Decide by the rule in CLAUDE.md and record it.

WORKFLOW
1. PREFLIGHT: confirm `git log -1` on your branch base equals origin/main. Run `sha256sum -c data/SHA256SUMS`. Read NOTES.md and SPIKES.md.
2. READ: in PRD.md, read "Story index", "Shared contracts", and only these areas of section 10: K. Tablet displays (US-053, US-054, US-055, US-056, US-057), plus "Shared contracts", US-028 and US-032 in F. Presenting (read for reference), US-040 in I. Settings (read for the card pattern), and PRD 5.4 (UI deltas). Read PRD 5.4 (UI deltas) if you build any screen. Open design/Main.dc.html or design/Audience.dc.html only for the screens you build, and only the relevant parts. Do not read the whole PRD.
3. PLAN: write a short plan (stories in order, files to create, test list per story) at the top of your NOTES.md session block. Do not wait for approval. Start.
4. CODE: strict TDD. For each criterion: write the test named with its ID, run it, see it fail, write the code, see it pass. One commit per story, message starting with the story ID. Targeted tests while iterating.
5. SELF-REVIEW: re-read your full diff against the non-negotiables and every criterion in scope. Fix what you find.
6. COMPLETION GATE: work the gate below item by item with evidence.
7. PR: push the branch and open a pull request to main whose description is the gate report, then a table: criterion ID | test | file:line, then "Criteria in scope not closed", then "Decisions for Alfian". Do NOT merge. If `gh pr create` is refused, use `gh api` (REST).

SCOPE
Stories: US-053, US-054, US-055, US-057, and US-056 except AC1 and AC2 (closed by session 26).
That is 20 criteria: 18 automated, 2 `[manual]`.
Automated criteria you must close: US-053-AC1, US-053-AC2, US-053-AC3, US-053-AC4, US-053-AC5, US-053-AC6, US-053-AC7, US-053-AC8, US-054-AC1, US-054-AC2, US-054-AC3, US-054-AC4, US-055-AC1, US-056-AC3, US-056-AC4, US-057-AC1, US-057-AC2, US-057-AC3.
`[manual]` criteria (write their steps into docs/MANUAL-CHECKS.md, never mark passed): US-055-AC2, US-056-AC5.
Nothing else. Do not start work that belongs to another session, even if it looks quick.

FILE SCOPE
You own (create and change freely):
- src/settings/cards/tablets/** (the card, its strings, port and name validation, the QR code)
- docs/TABLETS.md
- tests/** for your own criteria
Shared extension points (append only; do not restructure, rename or reformat):
- src/config/** (add the `remote` key to the schema and the seed, raise the config version by one, add one migration step; change no other key)
- src/settings/registry.ts (your card line only, order 500)
- src/presenting/** only for two things: Send is allowed when no audience window can exist and tablet displays are running, and the status text reads "Tablets only" in that case (string in the module that owns presenting strings). The reducer stays pure
- The host start-up path only to apply the saved `remote` setting once when the app opens, through the bridge
- src/platform/memory.ts (only if a test needs the in-memory bridge to report a remote status it cannot yet)
- docs/SETUP.md (one line pointing to docs/TABLETS.md)
- package.json, package-lock.json (the QR library only)
- tests/contract/**, docs/TARGETS.md, docs/PLATFORM.md (when you add a dependency, a browser/OS API or an OS-specific file)
- tests/fixtures/** (add, never change existing)
- NOTES.md, docs/MANUAL-CHECKS.md (append)
Read-only for you: PRD.md, CLAUDE.md, SESSIONS.md, prompts/**, data/**, assets/logos/**, design/**, scripts/coverage_check.py, and every source file not named above. If such a file has a defect that blocks you, do not fix it: record it in NOTES.md and report it under gate item 14.

NON-NEGOTIABLES
- With tablet displays off, nothing in presenting changes: every existing US-028, US-031 and US-032 test passes unmodified. If you need to edit one of those tests, stop and record why.
- The presenting reducer stays one pure function. Whether tablets are running is an input given to it or to the Send gate, never read from the bridge inside it.
- The migration never drops or rewrites a key it does not own. Test with a frozen fixture of the version that is current on main when you start, not a generated one.
- The QR code is made in the app from the address string alone: no network request, no image file, no service. Test it by decoding the drawn code and comparing with the address, character for character.
- The port and the name are saved on Enter or on leaving the field, never per keystroke; an invalid value is never saved or sent to the server.
- Labels, messages, the default port and the limits are read from the module that owns them. No literal in a component.
- The card follows the existing Settings cards' look. Do not redesign.
- docs/TABLETS.md is written for a volunteer: one action per step, what they should see after it, no jargon. Use fixed example addresses, never "today" or the current version.

FORKS ALREADY DECIDED (do not reopen)
- QR: one small library with no dependencies of its own (candidate `qrcode-generator`), contract test first in Chromium and WebKit. A decoder may be added as a dev dependency for tests only.
- The name rule in the card is the same rule session 26 enforces on the native side; read NOTES.md, session 26, for where it lives and do not write a second copy if it is reachable.
- No password, no pairing, no tablet list by name. The card shows addresses, a QR code and a count.
- "Tablets only" needs the server running, not a connected tablet.
- Quran paging without an audience window keeps using the reference size it already uses. US-054-AC4 is a test that the tablet page agrees with it, against session 26's fixture server.
- The guide's "Stay awake" step is Android's Developer options setting; the guide says how to turn Developer options on.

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
        Evidence: name each one and why. The 2 `[manual]` criteria (US-055-AC2, US-056-AC5) in scope belong here as "manual, unverified". A silently dropped criterion is the worst outcome of a session.

[ ] 15. Deviations from the PRD and decisions taken
        Evidence: anything built differently than specified, and every line you added to NOTES.md "Decisions for Alfian". An empty list is valid.

[ ] 16. Handoff written
        Evidence: the block you appended to NOTES.md "Session log"

Final line of your report, exactly one of:
VERDICT: 16/16. Session complete. PR: <link>
VERDICT: <n>/16. NOT DONE. Failed: <items>. Draft PR: <link>
```
