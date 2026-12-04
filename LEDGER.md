# Build ledger

Regenerate after every merge with:
`python3 scripts/coverage_check.py PRD.md tests src src-tauri`

Checksum as of 4 December 2026: 267 of 288 criteria covered (after session 18). The 21 uncovered are all `[manual]` and are tracked in `docs/MANUAL-CHECKS.md`, not here.

| Session | PR | Merged | Criteria closed | Open |
|---|---|---|---|---|
| 1 | [#1](https://github.com/mdalfianahmad/revamp-presenter/pull/1) | 2026-12-03 | 18: US-001-AC1–AC3, US-004-AC1–AC6, US-005-AC3–AC5, US-006-AC1–AC6 | US-001-AC4 (session 3); manual: US-001-AC5, US-001-AC6, US-005-AC1, US-005-AC2, US-005-AC6 |
| 2 | [#2](https://github.com/mdalfianahmad/revamp-presenter/pull/2) | 2026-12-03 | 35: US-002-AC1–AC7, US-003-AC1–AC4, US-007-AC1–AC4, US-008-AC1–AC5, US-009-AC1–AC4, US-010-AC1–AC4, US-041-AC1–AC6, US-041-AC8 | US-009-AC5 (session 5); US-010-AC5, US-041-AC7 (session 3); manual: US-003-AC5, US-007-AC5 |
| 3 | [#3](https://github.com/mdalfianahmad/revamp-presenter/pull/3) | 2026-12-03 | 40: US-028-AC2–AC6, AC8, US-029-AC1–AC6, US-030-AC1–AC7, US-031-AC1–AC5, US-032-AC1–AC4, US-033-AC1, AC2, AC4–AC6, US-049-AC1–AC4, US-001-AC4, US-010-AC5, US-041-AC7 | US-028-AC1, US-028-AC7 (session 8); US-033-AC3 (session 7); manual: US-033-AC7 |
| 4 | [#4](https://github.com/mdalfianahmad/revamp-presenter/pull/4) | 2026-12-03 | 19: US-034, US-035, US-036, US-040 automated criteria | manual: US-034-AC5, US-034-AC6, US-036-AC5, US-036-AC6 |
| 5 | [#5](https://github.com/mdalfianahmad/revamp-presenter/pull/5) | 2026-12-03 | 41: US-011 to US-018 automated criteria (except US-014-AC5), US-009-AC5 | US-014-AC5 (session 8); manual: US-016-AC5, US-017-AC6 |
| 6 | [#6](https://github.com/mdalfianahmad/revamp-presenter/pull/6) | 2026-12-03 | 14: US-042-AC1–AC8, US-043-AC1–AC6 | none |
| 7 | [#7](https://github.com/mdalfianahmad/revamp-presenter/pull/7) | 2026-12-03 | 53: US-019 to US-027 automated criteria (except US-025-AC8), US-033-AC3 | manual: US-025-AC8 |
| 8 | [#8](https://github.com/mdalfianahmad/revamp-presenter/pull/8) | 2026-12-04 | 20: US-037-AC1–AC6, US-038-AC1–AC4, US-039-AC1–AC7, US-028-AC1, US-028-AC7, US-014-AC5 | manual: US-037-AC7, US-039-AC8 |
| 9 | [#9](https://github.com/mdalfianahmad/revamp-presenter/pull/9) | 2026-12-04 | 23: US-044-AC1–AC3, US-045-AC1–AC9, US-046-AC1–AC4, US-046-AC7, US-047-AC1, US-047-AC2, US-047-AC4, US-047-AC6, US-048-AC1, US-048-AC2 | manual: US-044-AC4–AC6, US-046-AC5, US-046-AC6, US-047-AC3, US-047-AC5, US-048-AC3 |
| 10 | [#10](https://github.com/mdalfianahmad/revamp-presenter/pull/10) | 2026-12-04 | 2: US-005-AC1, US-005-AC2 (coverage fix at the build point, authorized by Alfian) | none |
| 11 | [#11](https://github.com/mdalfianahmad/revamp-presenter/pull/11) | 2026-12-04 | 0 new: US-043-AC5 extended to the audience window (offline slide images), post-build-point fix | none |
| 12 | [#13](https://github.com/mdalfianahmad/revamp-presenter/pull/13) | 2026-12-04 | 0 new: text-only revamp.sg pages fixed (5 seed links corrected, item 9 seeded text, ruling K), post-build-point fix | none |
| 13 | [#14](https://github.com/mdalfianahmad/revamp-presenter/pull/14) | 2026-12-04 | 0 new: logo white boxes blended into the cream (CSS multiply), live preview 112×63 → 208×117 while live, post-build-point owner requests | none |
| 14 | [#15](https://github.com/mdalfianahmad/revamp-presenter/pull/15) | 2026-12-04 | 0 new: live preview in its own collapsible panel while live (448×252 at 1280×800), owner request | none |
| 15 | [#16](https://github.com/mdalfianahmad/revamp-presenter/pull/16) | 2026-12-04 | 0 new: US-024 basmalah test split per surah (ruling E2) to fix CI timeouts; main green again | none |
| 16 | [#17](https://github.com/mdalfianahmad/revamp-presenter/pull/17) | 2026-12-04 | 0 new: text pages centred (CSS only), wheel scrolling for live text (live preview and audience window, US-001-AC3 amended with Alfian's approval), item 9 seeded `auto`, US-032-AC2 reworded (Alfian's approval); owner requests | manual: real trackpad/mouse wheel on macOS and Windows, wheel on the real audience window |
| 17 | [#19](https://github.com/mdalfianahmad/revamp-presenter/pull/19) | 2026-12-04 | 0 new PRD criteria; US-010-AC3 amended (Alfian) and covered: Resources view (revamp.sg/resources embedded via the shared Sunnah mechanism), Qasidah grid (79 index-linked + Prayer for Palestine, bundled PDF, Send stops at the qasidah's last page); owner requests. Two recovery rounds (CI, then review) | manual: Resources chrome hidden (macOS, Windows), Qasidah sample in installed app, bundled PDF present; cookie-banner selector unverified |
| 18 | [#20](https://github.com/mdalfianahmad/revamp-presenter/pull/20) | 2026-12-04 | 0 new: wheel step now published per frame (`flushSync`), fixing a two-step jump on the audience under load (s16 WebKit test failed 16/40, now 50/50) | none |
| 19 | [#22](https://github.com/mdalfianahmad/revamp-presenter/pull/22) | 2026-12-05 | 0 new: Resources rail entry is a native list (revamp.sg "Du'ā` & Ażkār" + "Islamic Seasons", 33 `auto` page items in 9 subgroups; 27 slides, 6 text), sendable and in Prepare for offline; Resources embed profile and `resourcesSite` removed (Sunnah embed unchanged); owner request | manual: Resources after "Restore default list" in installed app, one slides and one text item sent, offline after Prepare |
