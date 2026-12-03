# Build ledger

Regenerate after every merge with:
`python3 scripts/coverage_check.py PRD.md tests src src-tauri`

Checksum as of 3 December 2026: 53 of 288 criteria covered (after session 2). 25 are `[manual]` and are tracked in `docs/MANUAL-CHECKS.md`, not here.

| Session | PR | Merged | Criteria closed | Open |
|---|---|---|---|---|
| 1 | [#1](https://github.com/mdalfianahmad/revamp-presenter/pull/1) | 2026-12-03 | 18: US-001-AC1–AC3, US-004-AC1–AC6, US-005-AC3–AC5, US-006-AC1–AC6 | US-001-AC4 (session 3); manual: US-001-AC5, US-001-AC6, US-005-AC1, US-005-AC2, US-005-AC6 |
| 2 | [#2](https://github.com/mdalfianahmad/revamp-presenter/pull/2) | 2026-12-03 | 35: US-002-AC1–AC7, US-003-AC1–AC4, US-007-AC1–AC4, US-008-AC1–AC5, US-009-AC1–AC4, US-010-AC1–AC4, US-041-AC1–AC6, US-041-AC8 | US-009-AC5 (session 5); US-010-AC5, US-041-AC7 (session 3); manual: US-003-AC5, US-007-AC5 |
