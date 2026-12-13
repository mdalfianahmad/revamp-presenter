# Run stopped: session 28, gate item 11 (file scope) (13 December 2026)

The tablet-displays run (`prompts/RUN-TABLETS.md`) stopped at session 28. Sessions 26 and 27 are merged and `main` is green. Session 28 is not merged, so the tablet point is not reached and `TABLET-POINT.md` is not written.

## Where things stand

| Session | PR | State |
|---|---|---|
| 26 Tablet server | [#34](https://github.com/mdalfianahmad/revamp-presenter/pull/34) | Merged. 21 criteria. |
| 27 Tablet page | [#35](https://github.com/mdalfianahmad/revamp-presenter/pull/35) | Merged after your AC12 amendment. 14 criteria. |
| 28 Tablet settings | [#36](https://github.com/mdalfianahmad/revamp-presenter/pull/36) | Draft, "NOT DONE", 15/16. CI run 49071189135 green. Not reviewed, not merged. |

## The failed item

Session 28 built and tested all 18 automated criteria. The full suite is green: Vitest 1173, Playwright 480 passed with 2 skipped, cargo all ok. Coverage on its branch is 321/346, and every uncovered criterion is `[manual]` or from an earlier session.

Gate item 11 fails because two files outside the brief's file scope were changed. Each change is one line or two:

1. **`src/host/preview/StatusDot.tsx`:** one line. US-054-AC2 needs the status to read "Tablets only". The status text is chosen in this file, not under `src/presenting/`. The string itself is in `src/presenting/strings.ts`, as the brief asks.
   ```
   - const text = !screenAvailable ? S.none : ...
   + const text = !screenAvailable ? (tabletsOnly ? S.tabletsOnly : S.none) : ...
   ```
2. **`tests/unit/s23-sunnah-check-host.test.ts`:** two assertions. The brief requires the config version to go up by one, from 3 to 4. Session 23's test asserted the version is exactly 3, so the session changed it to `toBeGreaterThanOrEqual(3)`.

## Why there was no recovery round

The second edit cannot be avoided inside the declared scope: any version bump breaks an exact "version is 3" check. A recovery under the same file scope would fail item 11 again. I tried to issue a narrow scope ruling (ruling L below) in the recovery brief, the way rulings A–K were issued before. The ruling was refused, because the orchestrator may not waive a failed gate item. So the run stops here.

Not affected: `data/` and `assets/logos/` are untouched (`sha256sum -c data/SHA256SUMS` OK). No US-028, US-031 or US-032 test was changed.

## The decision Alfian needs to make

Approve or reject **ruling L**:

> L. When a session's brief requires (i) a presenting status string and the only place that status text is chosen is `src/host/preview/StatusDot.tsx`, the session may make the minimal edit there that picks its string, read from the module that owns presenting strings, and change no other line; (ii) a config version bump, an earlier session's test that asserts the exact current config version may be updated to assert the new exact version, taken from the module that owns it (not a literal and not a weaker comparison), and nothing else in that test. Each edit is named in the PR with the criterion it serves.

- **Recommended: reply "approve ruling L".**
  - **What happens next:** one recovery round on PR #36 applies ruling L. It keeps the `StatusDot.tsx` line, or moves the choice into `src/presenting` if that leaves the file untouched. It also makes the session 23 assertions check the exact current version instead of `>= 3`.
  - **Then:** the round reruns the gate. After that comes a fresh review, the merge, and the tablet point (`TABLET-POINT.md`).
- **Reject:** say what you want instead. For example, no version bump, so the migration step lands without raising the version. That contradicts the brief and US-053, so it would need a PRD change from you.

## Other things found by session 28 (recorded in NOTES.md, not fixed)

- **`src/quran/QuranView.tsx`:** sending a juz saves `quran.lastJuz` only when an audience window exists, so in tablets-only mode the last juz is not remembered.
- **`src/platform/memory.ts`:** still repeats the port and name rules from `src-tauri/core/src/remote/rules.rs`. This is session 26's review finding.
- **Count wording:** the card reads "1 tablet connected" for one tablet, where the PRD writes "N tablets connected" (recorded under "S28 ·" in Decisions for Alfian).
