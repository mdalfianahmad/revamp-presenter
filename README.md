# Revamp Presenter

Desktop app that shows revamp.sg resources, slide PDFs, Quran verses and hadith on a second display at Revamp, Relite and Bend the Bamboo events. The host browses privately and sends one thing at a time to the audience screen.

Status: prep complete, build not started. See `SESSIONS.md`.

## Where things are

| File | What it is | Read by |
|---|---|---|
| `PRD.md` | Requirements, 49 stories, 288 criteria | Build sessions (one area at a time) |
| `CLAUDE.md` | Standing rules for every session | Build sessions, automatically |
| `SESSIONS.md` | The 9-session plan, ownership map, checks | Alfian, the orchestrator |
| `prompts/` | One paste-ready prompt per session, the review prompt, and `RUN-ALL.md` | Alfian pastes `RUN-ALL.md` once |
| `docs/SETUP.md` | One-time setup, step by step | Alfian |
| `docs/LANDING.md` | What happens after each session | Alfian, the orchestrator |
| `docs/MANUAL-CHECKS.md` | Every check only a person can do | Alfian, at the build point |
| `NOTES.md`, `LEDGER.md` | Handoff notes and coverage record | Build sessions |
| `design/` | Signed-off UI source (two artboards) | Build sessions |
| `data/`, `assets/logos/` | Bundled text and logos. Read-only | The app |

## Credits and terms

- Quran text: Tanzil Project, Uthmani text, version 1.1. Creative Commons Attribution 3.0, verbatim copies only. Source: https://tanzil.net. The notice in `data/TANZIL_NOTICE.txt` must stay with the text. The text is in the column `arabic_tanzil_uthmani` of the CSV in `data/` and is never altered.
- Translation: Saheeh International, as distributed by Tanzil (`data/en.sahih.txt`, unmodified, last updated by Tanzil on 24 April 2011). Tanzil provides translations for non-commercial use; other uses need permission from the translator or publisher. See https://tanzil.net/trans/.
- Metadata: `data/quran-data.xml` from Tanzil (surah names, juz start points).
- The other columns of the CSV (`transliteration` and two edited English columns) are kept for provenance and are not used by the app.
- Logos belong to Revamp.sg, Relite.sg and Bend the Bamboo.

`data/SHA256SUMS` records the checksum of every bundled file.
