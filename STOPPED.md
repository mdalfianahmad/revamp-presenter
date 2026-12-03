# Run stopped at session 8

Date: 3 December 2026. Written by the orchestrator (prompts/RUN-ALL.md).

## Where the run is

| Session | PR | State |
|---|---|---|
| 1 to 7 | [#1](https://github.com/mdalfianahmad/revamp-presenter/pull/1) to [#7](https://github.com/mdalfianahmad/revamp-presenter/pull/7) | Merged. Main CI green. Coverage 220/288 (LEDGER.md). |
| 8 | [#8](https://github.com/mdalfianahmad/revamp-presenter/pull/8) | Open and ready for review, at head `4862e7f`. CI green, no conflict, gate 16/16. The review says DO NOT MERGE. |
| 9 | none | Not started. |

## Why it stopped

Session 8 has had two attempts: the original session (12/16, failing items 6, 8, 11 and 14) and the one recovery RUN-ALL allows. The recovery reached 16/16 and CI is green. The review then found 1 BLOCKING finding. I may not waive a BLOCKING finding, and session 8 has no recovery left, so the run stops.

## The BLOCKING finding

**US-039-AC7, which also affects US-039-AC1.**

PRD US-039-AC7: "If capture fails **or permission is denied**, the host sees 'Could not capture the window. On Mac, allow Screen Recording for Revamp Presenter in System Settings. Code SHOT-CAPTURE.' and nothing is sent."

What the code does: `src-tauri/src/screenshot.rs:124-135` and `:292-300`. On macOS and Windows, when the window capture (`xcap`) fails in the Sunnah view, including when Screen Recording is denied, the app silently captures only the Sunnah webview. No SHOT-CAPTURE message appears, and the selection can be sent. The frozen image is then not "the host window's content" (US-039-AC1): everything outside the Sunnah area is black. Three places assert this behaviour:
- the test `src-tauri/src/screenshot.rs:506`;
- the manual steps `docs/MANUAL-CHECKS.md:121`;
- the AC7 unit test `tests/unit/us-039-screenshot.test.tsx:248`, which only proves the message on the in-memory bridge.

**Cause, stated plainly: my own recovery brief.** The session 8 brief says "Build the fallback behind the same bridge method", and spike (c) names a webview snapshot fallback. When I wrote the recovery brief, I told the session to show SHOT-CAPTURE "only if the fallback also fails". That contradicts the wording of AC7. The session flagged it as a deviation (`NOTES.md:114`) and followed my brief. The PRD criterion wins over the brief, so the reviewer was right to block.

The fix is small. The session recorded it as a one-line reverse in `src-tauri/src/screenshot.rs`: show SHOT-CAPTURE whenever the window capture fails, or at least on a permission failure. Then the following must change to match:
- the test at `:506`;
- the manual steps;
- the fallback switch, which either goes or is kept only for a failure that is not a permission failure.

## The decision Alfian needs to make

**Decision: allow one more fix session on PR #8, for this finding only?**

- **Yes (recommended).** One fresh Opus session on `session/8-sunnah-screenshot`:
  - Make any window-capture failure on every platform show SHOT-CAPTURE and send nothing, as AC7 says. This includes permission denied.
  - Remove the fallback from the capture path, or keep it only behind a path AC7 does not cover. Removing it is cheapest and closest to the PRD.
  - Rewrite the test at `src-tauri/src/screenshot.rs:506` to assert the message, and show it red against the current code.
  - Fix the manual steps.
  - Re-run the gate, re-review, merge, then session 9 and the build point.

  The webview snapshot fallback from spike (c) then becomes an open idea for after the build point. It only makes sense if the PRD changes AC7.
- **No.** PR #8 stays unmerged and the build stops here.

## Other things already decided by the orchestrator, pending Alfian (listed again at the build point)

These are recorded verbatim in NOTES.md "Decisions for Alfian" and in SESSIONS.md:
- Rulings A to E: shared extension points.
- F: an earlier test stricter than the PRD may be narrowed to the PRD's wording. Session 2's US-003 format checks now accept a lowercase first letter, for "sunnah.com did not load.".
- G: a minimal fix is allowed in an earlier session's command signatures. `WebviewWindow` becomes `Webview` so that host commands work while the Sunnah view is open.
- H: a seed value named in a brief's decided fork is a declared edit.

On PR #8, under E2, session 2's seed-scan test got a 30 s timeout and no assertion changed. The scan parses every file once per label; the real fix, one parse per file, belongs to session 2's harness.

The 8 NON-BLOCKING findings of the review are in the PR #8 review output. They are not yet recorded in NOTES.md, because the PR is not merged.

## State left behind

- `main` is at `65fbec3`. Its CI is green and `data/SHA256SUMS` passes.
- PR #8 is open and ready for review, but not mergeable under the rules. Do not merge it as it is.
- Nothing was tagged or released. No secret was touched. No repository setting was changed.
