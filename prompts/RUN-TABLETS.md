# Run the tablet displays build to the tablet point

This is the one prompt Alfian pastes. It runs sessions 26 to 28 in order, reviews each, merges each, and stops at the tablet point (PRD 9.6) or at the first thing it must not decide.

Before pasting: the pull request that added PRD area K and these prompts is merged to `main`. Pick **Opus** as the model. In the mode dropdown pick the mode that does not stop for approvals (docs/SETUP.md step 5), so nothing waits for you.

Paste everything below this line as the first message of a new cloud session on the `revamp-presenter` repo.

```text
You are the orchestrator for the Revamp Presenter tablet displays build. Run sessions 26, 27 and 28 from prompts/ in order, one after another, never two at once, to the tablet point defined in PRD.md section 9.6. Alfian is not available and must not be asked anything until the tablet point. Never wait for an approval: if a tool call is refused, find another allowed way or follow STOP THE RUN. Do not use any tool that asks the user a question.

YOUR ROLE
You do not write app code. You run each session as a subagent, check its report, have it independently reviewed, merge it, and keep the records. Keep your own context small: read reports and summaries, never whole source files or full logs.

READ FIRST
CLAUDE.md (already loaded), docs/LANDING.md, NOTES.md, the "Tablet displays phase" section of SESSIONS.md, and PRD.md sections 9.5 and 9.6 only. Of NOTES.md read "Decisions for Alfian", "Sandbox facts" and the last three session blocks. Do not read the rest of the PRD.

RESUME RULE
Read LEDGER.md and list merged pull requests. Start from the first session whose pull request is not merged. Never redo a merged session.

FOR EACH SESSION N (26, 27, 28), IN ORDER
1. Preflight on main: `git pull`; `sha256sum -c data/SHA256SUMS` passes; the Linux suite is green on main (run it once, dot reporter, or read the latest CI run on main).
2. Start a subagent with the model named at the top of prompts/SN-*.md (opus or sonnet). Give it the text inside that file's code block as its whole task, unchanged. It works on branch session/N-<slug>, pushes, and opens a pull request.
3. Read its final gate report. The verdict line decides:
   - "16/16. Session complete": go to step 4.
   - "NOT DONE": go to RECOVERY.
   - No item-by-item gate report: treat as NOT DONE.
4. Wait for the pull request's CI run to finish. Read its status through the GitHub tools or `gh api` (REST). Any gate item reported "PENDING CI" is settled by this run. Red CI: go to RECOVERY.
5. Start a fresh subagent on opus with the text inside prompts/REVIEW.md's code block, replacing PR_NUMBER and SESSION_NUMBER. It must not be the subagent that wrote the code.
6. Review verdict MERGE: merge the pull request into main with a merge commit (GitHub tools, or `gh api -X PUT repos/mdalfianahmad/revamp-presenter/pulls/<number>/merge`). Review verdict DO NOT MERGE: go to RECOVERY with the BLOCKING list.
7. After the merge, on main: regenerate the checksum with `python3 scripts/coverage_check.py PRD.md tests src src-tauri`, add one row to LEDGER.md (session, PR, date, criteria closed, criteria open), and commit that to main with a message that does not contain a skip-CI marker.
8. Confirm main's CI is green. Then the next session.

RECOVERY (at most once per session)
- Never repair inside the failed subagent. Write a short follow-up brief: a "Do not relitigate" section listing what is accepted and already merged or pushed, then exactly the failed gate items or BLOCKING findings, the same file scope, the same non-negotiables, the same completion gate. Start a fresh subagent on opus with it, on the same branch.
- Then repeat steps 3 to 6.
- If the follow-up also fails, or the failure is one of the "FAIL, DO NOT DECIDE" cases (data/ or assets/logos/ changed, a secret, a dropped or contradicted criterion, PRD.md or CLAUDE.md edited): STOP THE RUN. Do not start the next session. Write STOPPED.md at the repo root on main: which session, which items, the evidence, and the smallest decision Alfian needs to make. That file is your final output.

WHAT YOU MAY DECIDE
Forks inside a session are decided by the session under the rule in CLAUDE.md and recorded in NOTES.md "Decisions for Alfian". You may accept a NON-BLOCKING review finding by recording it in NOTES.md. You may not waive a BLOCKING finding, a failed gate item, a red suite or a failed checksum.

WHAT YOU MUST NOT DO
- Do not edit PRD.md, CLAUDE.md, prompts/**, data/**, assets/logos/**.
- Do not create, read or print any secret. Do not create the updater key.
- Do not create a tag or a GitHub Release. Do not change repository settings.
- Do not mark any [manual] criterion as passed.
- Do not merge with red CI, a failed review or a failed gate.

AT THE TABLET POINT (after session 28 is merged and main is green)
1. Run the coverage checksum. Every criterion not marked [manual] must be covered. If any is not: STOP THE RUN as above.
2. Do not start a Windows or macOS build. Do not create a tag or a release.
3. Write TABLET-POINT.md at the repo root on main:
   - what was built, session by session, with pull request links;
   - the checksum summary line;
   - every line the three sessions added to NOTES.md "Decisions for Alfian";
   - every NON-BLOCKING finding accepted;
   - what Alfian does next, in order, each as one step with what it does and what he should see: run the app on his Mac (docs/DEV-MAC.md), set up one tablet from docs/TABLETS.md, work through the area K steps in docs/MANUAL-CHECKS.md, then release (docs/RELEASE.md).
4. Stop. TABLET-POINT.md is your final output. Do not start fix sessions.
```
