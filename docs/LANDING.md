# After each session: the landing loop

Read by: the orchestrating session (during the run), and Alfian (for fix sessions after the build point).

Cloud sessions push a branch and open a pull request on GitHub. Nothing is on `main` until the pull request is merged. A session can finish perfectly and `main` still looks untouched: that is normal.

## The order, always

1. **Gate report.** Read the session's last message. The final line is the verdict. No item-by-item gate report means the gate failed.
2. **CI.** The pull request's Linux test run must be green.
3. **Review.** A fresh session, on Opus, runs `prompts/REVIEW.md` against the pull request. It must not be the session that wrote the code.
4. **Merge.** Only with a 16/16 gate, green CI and a MERGE verdict.
5. **Record.** Regenerate the checksum, add a row to `LEDGER.md`.
6. **Confirm `main` is green.** Then the next session.

During the run to the build point, the orchestrator does all six.

## When a session fails

- Do not repair it in the same conversation. One failed follow-up is the limit. A conversation that is patched over and over re-sends its whole history every turn and costs several times a fresh one.
- Write a short follow-up brief: what is accepted ("do not relitigate"), then exactly the failed items, the same file scope and the same gate. Run it fresh, on Opus.
- If the follow-up fails too, stop. During the run, the orchestrator writes `STOPPED.md` and waits for Alfian.

A failed gate with every failure named is a good report. A 16/16 with no evidence is not.

## Things that look like bugs and are not

- A criterion marked `[manual]` shows as uncovered in the checksum. Expected. It is tracked in `docs/MANUAL-CHECKS.md`.
- A gate item says "PENDING CI". The sandbox could not run that tool; the pull request's CI run is the evidence.
- Criteria of later sessions show as uncovered. Expected until those sessions merge.

## For Alfian: landing a fix session by hand (after the build point)

You do not need the terminal for this.

1. Start the fix session at https://claude.ai/code on the repo, environment `revamp-presenter`, with the brief I give you.
2. When it finishes, open the pull request link in its last message. On the pull request page, look for a green tick beside "All checks have passed". A red cross means stop and tell me.
3. Start a second new session. Paste the code block from `prompts/REVIEW.md`, replacing `PR_NUMBER` and `SESSION_NUMBER` with the numbers. Wait for its verdict line.
4. If it says MERGE: on the pull request page click **Merge pull request**, then **Confirm merge**. You should see "Pull request successfully merged and closed".
5. If it says DO NOT MERGE: copy its BLOCKING list to me. Do not ask the first session to fix it.

## The QA pass

After the build point, one pass through the running app with `docs/MANUAL-CHECKS.md`, on the Mac and then on Windows. One batched punch list. Then two or three scoped fix sessions. When the same visual defect shows up in several places, it is fixed once in the shared component, not place by place.
