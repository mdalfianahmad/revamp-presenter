# STOPPED: build point, coverage gap

Date: 4 December 2026. Main is at 0f48777. Sessions 1–9 are merged, and main CI is green on the PR #9 merge (62f2263).

## Where it stopped
At build point step 1, the coverage checksum: `python3 scripts/coverage_check.py PRD.md tests src src-tauri` reports 265 of 288 covered and 23 uncovered. 21 of the 23 are marked `[manual]` in the PRD. These two are not:

- `US-005-AC1`: `SPIKES.md` has one entry per spike (a) to (f) with: what was tried, the result, the decision, and what remains `[manual]`.
- `US-005-AC2`: Spike (a) records the HTTP status and content type of the revamp.sg `?format=json` fetch, and saves one HTML and one JSON response as test fixtures.

Session 1's brief treated them as manual. NOTES.md records this as a PRD/brief disagreement for Alfian. The steps are in `docs/MANUAL-CHECKS.md`. RUN-ALL says every criterion not marked `[manual]` must be covered, and I may not waive it.

Not done because of the stop: the Windows build dispatch and BUILD-POINT.md.

## What is needed to continue (pick one)
- **A (recommended):** a small fix session off main that adds one repo test, `tests/repo/us-005-spikes.test.ts`, with no other change:
  - US-005-AC1: parse `SPIKES.md` and assert entries (a) to (f) each have "What was tried", "Result", "Decision" and "Remains [manual]".
  - US-005-AC2: assert that the spike (a) entry states the HTTP status and content type, and that the fixtures it names exist under `tests/fixtures/revamp/`.

  Then review, merge, re-run the checksum and do the build point. It is the cheapest option and the closest to the PRD.
- **B:** Alfian rules that US-005-AC1/AC2 are manual, as session 1's brief did. The PRD stays unedited, the ruling is recorded in NOTES.md, and the build point continues.
