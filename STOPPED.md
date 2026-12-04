# STOPPED — Session 9, recovery failed

Date: 4 December 2026. Main: 3b023dc (sessions 1–8 merged, main CI green).

## Where it stopped
Session 9 (lifecycle and updates), [PR #9](https://github.com/mdalfianahmad/revamp-presenter/pull/9), branch `session/9-lifecycle-updates`, head 6507aef. PR is a draft. Not merged.

## What happened
1. First run: 16/16 gate, CI green (run 47266794156).
2. Review: DO NOT MERGE. BLOCKING: the US-044-AC2 test never checked the About card against a bumped version (proxy through a TypeScript copy of Tauri's version logic).
3. Recovery (the one allowed): fixed the finding. The test now builds a bumped copy (package.json 7.3.11, Cargo.toml 0.1.0) and asserts real `update_info` returns 7.3.11. Shown red against the `env!("CARGO_PKG_VERSION")` mutant. CI green on 6507aef (run 47273615945).
4. Gate: 15/16. Item 8 (full suite) FAILED. The one gate Vitest run had 1 failure in 637: `tests/unit/us-012-slides.test.tsx` US-012-AC1 (session 5 timing race).
   - 10 extra runs with the new test: 2 failures (US-012-AC1, US-039-AC2).
   - 10 runs without it: 1 failure (US-039-AC2).
   - The bumped-copy cargo build runs inside the parallel Vitest run and likely widens the US-012 race.

RUN-ALL: recovery is at most once per session, and a failed gate item cannot be waived. So the run stops here. Nothing past session 9 was done: no review of the fix, no merge, no build point, no Windows build.

## What is needed to continue (pick one)
- A. One more fix session on PR #9, scoped to item 8:
  - Move the bumped-copy build out of the parallel Vitest run (a `vitest.config.ts` global setup, or its own CI step).
  - Fix the races in `tests/unit/us-012-slides.test.tsx` (session 5) and `tests/unit/us-039-screenshot.test.tsx` (session 8) with waits only.
  - Then re-review, merge and do the build point.
- B. Do the flaky-test fix as its own session off main first, then re-run the PR #9 gate.

My recommendation: A. It is the smallest step to a clean gate. The known session 5 PDF flakes (`us-017-pdf.spec.ts`, `us-017-pdf-view.test.tsx`) can go in the same fix.

## Open review findings on PR #9 (NON-BLOCKING, not yet recorded in NOTES.md)
1. TDD was not strict for several tests. US-044-AC3, the US-046-AC4 workflow checks, the US-046 unit tests and the core US-047 tests passed on their first run, because earlier commits already had the code. The PR states this.
2. `window.__REVAMP_MEMORY_UPDATE__` in `src/platform/memory.ts` is unused dead code.
3. `contract_single_instance.rs` does not follow ruling B naming. The PR names it.
4. `lib.rs` registers plugins, not only commands. The PR names it.
5. `docs/TARGETS.md:82` mentions `RunEvent::ExitRequested`, but no code uses it.
6. The stale comment path in the US-044 test. Fixed in the recovery.
7. Duplicate version copies: both Cargo.toml files and package-lock.json.
8. `store.install` shows UPDATE-DOWNLOAD for every error that is not a signature error.
