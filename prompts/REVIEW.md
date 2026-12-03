# Review pass (run after every session, in a fresh context)

Model: **Opus**. The session that wrote the code must not be the one that certifies it.

The orchestrator fills in the PR number and the session number when it starts this pass. If you run it by hand, replace the two words in capitals in the first line.

```text
Review pull request number PR_NUMBER (session SESSION_NUMBER of Revamp Presenter) against the PRD. You did not write this code. Nobody is available to answer questions.

1. Read CLAUDE.md, prompts/S<SESSION_NUMBER>-*.md (the brief the session was given), the PRD areas that brief names plus "Shared contracts", and the full PR diff.
2. For each criterion the PR claims to close: verify from the DIFF that it is implemented, and that the named test exercises it. Read what the test asserts, not whether it is green. A test that passes for the wrong reason, asserts a proxy, or would still pass with the feature removed is a BLOCKING finding.
3. Run `python3 scripts/coverage_check.py PRD.md tests src src-tauri`. Compare with the PR's manifest and with the brief's list of automated criteria. Any automated criterion from the brief that is uncovered and not named under "not closed" is BLOCKING.
4. Run `sha256sum -c data/SHA256SUMS`. Any failure is BLOCKING.
5. Check the non-negotiables in the brief one by one against the diff. In particular: any transform of Arabic or translation text; any `@tauri-apps` import outside src/platform; any literal URL, label or selector outside the seed config; any unsanitised HTML render; any secret; any `[manual]` criterion marked passed.
6. Check file scope: list files changed outside the brief's "You own", the shared extension points and its declared edits. Each one is BLOCKING unless the PR names it and the reason.
7. Check the criteria the PR says it did NOT close: genuinely blocked, or dropped?
8. Check the diff for work that traces to no criterion in scope.
9. Check the CI run on the PR: Linux tests green, and no Windows or macOS job triggered.

Report exactly:
BLOCKING: numbered list, each with file:line and the criterion ID. Or "none".
NON-BLOCKING: numbered list. Or "none".
VERDICT: MERGE or DO NOT MERGE, in one line.

Do not fix anything. Do not push. Do not merge.
```
