# Build ledger

Regenerate after every merge with:
`python3 scripts/coverage_check.py PRD.md tests src src-tauri`

Checksum as of 3 December 2026: 18 of 288 criteria covered (after session 1). 25 are `[manual]` and are tracked in `docs/MANUAL-CHECKS.md`, not here.

| Session | PR | Merged | Criteria closed | Open |
|---|---|---|---|---|
| 1 | [#1](https://github.com/mdalfianahmad/revamp-presenter/pull/1) | 2026-12-03 | 18: US-001-AC1–AC3, US-004-AC1–AC6, US-005-AC3–AC5, US-006-AC1–AC6 | US-001-AC4 (session 3); manual: US-001-AC5, US-001-AC6, US-005-AC1, US-005-AC2, US-005-AC6 |
