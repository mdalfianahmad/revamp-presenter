# Session 26: Tablet server, live stream and images

Model: **Opus**. It opens a network port in the app and is the base the other two tablet sessions build on. Set the model before pasting. Do not switch model mid-session.

Branch: `session/26-tablet-server`. Base: current `main`.

Paste everything below this line as the first message of a fresh session. (`prompts/RUN-TABLETS.md` does this for you.)

```text
SESSION 26 (TABLET DISPLAYS, 1 OF 3): TABLET SERVER, LIVE STREAM AND IMAGES

You are building one part of Revamp Presenter. CLAUDE.md is loaded automatically and its rules apply. Nobody is available to answer questions during this session (PRD 9.5 and 9.6). Do not ask. Do not use any tool that asks the user a question. Decide by the rule in CLAUDE.md and record it.

WORKFLOW
1. PREFLIGHT: confirm `git log -1` on your branch base equals origin/main. Run `sha256sum -c data/SHA256SUMS`. Read NOTES.md and SPIKES.md.
2. READ: in PRD.md, read "Story index", "Shared contracts", and only these areas of section 10: K. Tablet displays (US-050, US-051, and US-056-AC1 and US-056-AC2 only), plus the "Tablet displays" entry in "Shared contracts" and PRD 8.2 and 9.6. Read PRD 5.4 (UI deltas) if you build any screen. Open design/Main.dc.html or design/Audience.dc.html only for the screens you build, and only the relevant parts. Do not read the whole PRD.
3. PLAN: write a short plan (stories in order, files to create, test list per story) at the top of your NOTES.md session block. Do not wait for approval. Start.
4. CODE: strict TDD. For each criterion: write the test named with its ID, run it, see it fail, write the code, see it pass. One commit per story, message starting with the story ID. Targeted tests while iterating.
5. SELF-REVIEW: re-read your full diff against the non-negotiables and every criterion in scope. Fix what you find.
6. COMPLETION GATE: work the gate below item by item with evidence.
7. PR: push the branch and open a pull request to main whose description is the gate report, then a table: criterion ID | test | file:line, then "Criteria in scope not closed", then "Decisions for Alfian". Do NOT merge. If `gh pr create` is refused, use `gh api` (REST).

SCOPE
Stories: US-050, US-051, and two criteria of US-056 (the rest of US-056 is session 28's).
That is 22 criteria: 21 automated, 1 `[manual]`.
Automated criteria you must close: US-050-AC1, US-050-AC2, US-050-AC3, US-050-AC4, US-050-AC5, US-050-AC6, US-050-AC7, US-050-AC8, US-050-AC9, US-051-AC1, US-051-AC2, US-051-AC3, US-051-AC4, US-051-AC5, US-051-AC6, US-051-AC7, US-051-AC8, US-051-AC9, US-051-AC10, US-056-AC1, US-056-AC2.
`[manual]` criteria (write their steps into docs/MANUAL-CHECKS.md, never mark passed): US-050-AC10.
Nothing else. Do not start work that belongs to another session, even if it looks quick.

FILE SCOPE
You own (create and change freely):
- src-tauri/core/src/remote/** (the whole server: listener, routes, stream, image store, the name announcement, limits, the Content-Security-Policy text; no `tauri` dependency)
- A test-only fixture program in the core crate (an example or a bin target) that serves a folder from disk on 127.0.0.1 with the real server, and has a second, loopback-only control port through which tests publish states. The control port exists in the fixture program only, never in the library or the app
- src-tauri/src/remote.rs (thin: the commands, the bundle's files, the audience window's inner size at publish)
- remote.html and src/remote/main.tsx (a minimal shell only: a black page that loads; session 27 builds the page)
- tests/** for your own criteria
Shared extension points (append only; do not restructure, rename or reformat):
- src/platform/** (add `remoteApply`, `remoteStatus`, `onRemoteStatus` and their types to the host bridge, its in-memory implementation and its Tauri implementation; change no existing method; add nothing to the audience bridge)
- src-tauri/src/lib.rs (register your commands; add the one call that hands each published state to the server; change no existing behaviour), src-tauri/core/src/lib.rs (your `mod` line), src-tauri/tauri.conf.json, src-tauri/capabilities/**, src-tauri/permissions/** (host window only)
- vite.config.ts (add the `remote` input only), playwright.config.ts (add the fixture server only), .github/workflows/test.yml (only if the fixture must be built before Playwright runs; keep every US-006 rule)
- src/log/errors.ts (append `REMOTE-PORT`, `REMOTE-NO-NETWORK`, `REMOTE-START`, `REMOTE-NAME`)
- package.json, package-lock.json, src-tauri/Cargo.toml, src-tauri/core/Cargo.toml, Cargo.lock (your dependencies only)
- tests/contract/**, docs/TARGETS.md, docs/PLATFORM.md (when you add a dependency, a browser/OS API or an OS-specific file)
- tests/fixtures/** (add, never change existing)
- NOTES.md, docs/MANUAL-CHECKS.md (append)
Read-only for you: PRD.md, CLAUDE.md, SESSIONS.md, prompts/**, data/**, assets/logos/**, design/**, scripts/coverage_check.py, and every source file not named above. If such a file has a defect that blocks you, do not fix it: record it in NOTES.md and report it under gate item 14.

NON-NEGOTIABLES
- The server is read-only. No route, header, query string or body changes anything. If you find yourself reading a request body or adding a route that is not in "Shared contracts", stop.
- Off means no socket. The server never starts by itself; it starts only through `remoteApply` from the host window.
- The published state passes through untouched except for one thing: a whole string value that is a `data:image/` URL becomes `/asset/<id>`. No other string is trimmed, normalised, re-encoded or rebuilt. Prove it with real verses from data/ (read, never edit) and with a sanitised-HTML fixture.
- All server logic is in the core crate behind a small "where do the bundle's files come from" interface: a folder on disk for the fixture, the app's embedded bundle in the app. `cargo test -p core` must run it with no window.
- Publishing never waits for a tablet. The existing publish command returns as fast as before; a stalled or slow tablet delays neither it nor the other tablets.
- Limits and the policy text each live in one module. Time comes from an injectable clock.
- Each new crate: contract test first, seen red, then a row in docs/TARGETS.md.
- The name announcement sits behind a small interface with a fake for tests, so US-056-AC1 and AC2 are tested without a real network. It announces only while the server runs and never answers for a name other than the configured one.
- `remoteApply` takes the port and the name together; the name is validated on the native side too (same rule as "Shared contracts") and an invalid one is refused, never announced.
- No password, no TLS, no logging of tablet addresses beyond a count.

FORKS ALREADY DECIDED (do not reopen)
- The stream is Server-Sent Events over plain HTTP/1.1. Not WebSocket.
- HTTP: `tiny_http` is the candidate. Its contract test: two events written 200 ms apart arrive at a client as two separate reads before the connection closes. If that cannot be made to pass, write the GET-only server on `std::net`. Do not add an async runtime of your own.
- Hashing: the `sha2` crate. Base64 decoding and the laptop's network addresses: one small maintained crate each (candidates `base64`, `if-addrs`), each with its contract test.
- The app's bundle files come from Tauri's asset resolver. If a test shows it cannot serve them from the built app, record it in NOTES.md "Decisions for Alfian" and ship the bundle folder as an app resource instead.
- The stage size is read from the audience window when a state is published, on the native side. The host page is not changed for it.
- Name announcement: mDNS through one maintained pure-Rust crate (candidate `mdns-sd`), with its contract test. If the sandbox and CI have no multicast, the contract test checks the records the crate is given and what it sends on a loopback socket, and the real lookup stays `[manual]` (US-056-AC5). If no crate passes, report US-056-AC1 as not closed; do not write an mDNS responder by hand.
- The QR code is session 28's. No pairing code, no Android app.

FAIL, DO NOT DECIDE
End the session as NOT DONE, with the reason, if finishing would require any of: changing a file under data/ or assets/logos/; creating, reading or printing a secret; dropping a criterion or building against its wording; editing PRD.md or CLAUDE.md; a dependency whose contract test fails in WebKit or Chromium with no alternative.

VERIFICATION
Dot reporters only. Full suite, production build, lint and typecheck exactly once, before the gate. Expected CI on your PR: one Linux test run, about 8 minutes, free (public repo). Your PR must not trigger a Windows or macOS build. The fixture program must build in that Linux run.

COMPLETION GATE

You are NOT done when the code works. You are done when every item below is checked and you have reported the evidence for each.

Work through this list in order at the end of the session. For each item, report PASS with the evidence, or FAIL with what is missing. Do not summarize. Report item by item.

If ANY item fails: you are not done. Say so plainly, state which items failed, and stop. Do not open the PR as ready: open it as a draft so the work is not lost, and title it "NOT DONE". Do not describe the session as complete, finished or successful. A session that stops at 12 of 15 with an honest list is a good outcome. A session that claims 15 of 15 without evidence is a failure however good the code is.

Never mark an item PASS because it is probably fine, because it worked earlier, or because it is out of scope. "Out of scope" is a FAIL with a reason.

A `[manual]` criterion is never PASS. List it under item 14 as "manual, unverified" and make sure its steps are in docs/MANUAL-CHECKS.md.

If the sandbox cannot run a tool an item names (see NOTES.md "Sandbox facts"), report that item as "PENDING CI" and give the CI run on your PR as evidence once it finishes. Do not substitute a weaker check and call it PASS.

[ ] 1. Every story in scope implemented
       Evidence: each story ID and the files implementing it

[ ] 2. Every automated criterion in scope has a test naming its ID (21 criteria)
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
        Evidence: name each one and why. The 1 `[manual]` criteria (US-050-AC10) in scope belong here as "manual, unverified". A silently dropped criterion is the worst outcome of a session.

[ ] 15. Deviations from the PRD and decisions taken
        Evidence: anything built differently than specified, and every line you added to NOTES.md "Decisions for Alfian". An empty list is valid.

[ ] 16. Handoff written
        Evidence: the block you appended to NOTES.md "Session log"

Final line of your report, exactly one of:
VERDICT: 16/16. Session complete. PR: <link>
VERDICT: <n>/16. NOT DONE. Failed: <items>. Draft PR: <link>
```
