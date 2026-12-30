// Alfian's request, 30 December 2026 ("yes, build the Release button"): one manual workflow on GitHub
// that tags the version in package.json, builds Windows, then the Mac, and checks the update feed.
// `scripts/release.sh` runs here as it runs there, with a stand-in for `gh` that keeps its state in a
// folder and records every change it is asked to make.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parseWorkflow } from "../harness/workflows";

const NAME = "No PRD criterion: Alfian's request, 30 December 2026: Release button";
const WF = ".github/workflows/release.yml";
const SHA = "a".repeat(40);

/** Files in the state folder: tag, feed (latest.json), test (status), fail-<workflow>, calls. */
const FAKE_GH = `#!/usr/bin/env bash
cd "$STATE"
args="$*"
case "$args" in
  "api repos/o/r/git/matching-refs/tags/v1.2.3 "*) [ -f tag ] && echo refs/tags/v1.2.3; exit 0;;
  "api -X POST repos/o/r/git/refs "*) echo "tag $args" >> calls; touch tag;;
  "run list --workflow test.yml "*) [ -f test ] && echo 7; exit 0;;
  "run view 7 "*) cat test; [ -f test-next ] && mv test-next test; exit 0;;
  "run list --workflow build-"*) cat "run-$4" 2>/dev/null || echo 0;;
  "workflow run "*) echo "$args" >> calls; id=$(( $(cat last 2>/dev/null || echo 100) + 1 )); echo $id > last; echo $id > "run-$3"; echo "$3" > "wf-$id";;
  "run view "*) wf=$(cat "wf-$3"); if [ -f "fail-$wf" ]; then echo "completed failure"; exit 0; fi
    if [ "$wf" = build-windows.yml ]; then echo '{"version":"1.2.3","platforms":{"windows-x86_64":{}}}' > feed; else [ -f no-mac-entry ] || echo '{"version":"1.2.3","platforms":{"windows-x86_64":{},"darwin-aarch64":{}}}' > feed; fi
    echo "completed success";;
  "release download v1.2.3 --pattern latest.json --output -") if [ -f feed ]; then cat feed; else echo "release not found" >&2; exit 1; fi;;
  *) echo "unexpected gh $args" >&2; exit 97;;
esac
`;

function release(state: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "s36-"));
  for (const [f, text] of Object.entries({ test: "completed success", ...state })) if (text !== "absent") writeFileSync(join(dir, f), text);
  writeFileSync(join(dir, "gh"), FAKE_GH);
  chmodSync(join(dir, "gh"), 0o755);
  const run = spawnSync("bash", ["scripts/release.sh", "1.2.3", SHA], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, STATE: dir, GITHUB_REPOSITORY: "o/r", RELEASE_POLL_SECONDS: "0", GITHUB_STEP_SUMMARY: join(dir, "summary") },
  });
  const calls = existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8").trim().split("\n") : [];
  return { code: run.status, out: run.stdout + run.stderr, calls };
}

const TAG = `tag api -X POST repos/o/r/git/refs -f ref=refs/tags/v1.2.3 -f sha=${SHA} --silent`;
const WINDOWS = "workflow run build-windows.yml --ref v1.2.3";
const MAC = "workflow run build-macos.yml --ref v1.2.3 -f tag=v1.2.3";
const FEED = (...p: string[]) => JSON.stringify({ version: "1.2.3", platforms: Object.fromEntries(p.map((k) => [k, {}])) });

describe(NAME, () => {
  test(`${NAME}: a new version is tagged, built for Windows, then for the Mac, in that order`, () => {
    const r = release({});
    expect(r.out).toContain("v1.2.3 is released");
    expect(r.code).toBe(0);
    expect(r.calls).toEqual([TAG, WINDOWS, MAC]);
  });

  test(`${NAME}: tests still running are waited for; red or absent tests stop it before the tag`, () => {
    expect(release({ test: "in_progress ", "test-next": "completed success" }).calls).toEqual([TAG, WINDOWS, MAC]);
    for (const status of ["completed failure", "completed cancelled", "absent"]) {
      const r = release({ test: status });
      expect(r.code, status).toBe(1);
      expect(r.calls, status).toEqual([]);
      expect(r.out).toMatch(/tests/i);
    }
  });

  test(`${NAME}: pressing it again does only what is missing`, () => {
    expect(release({ tag: "" }).calls).toEqual([WINDOWS, MAC]);
    expect(release({ tag: "", feed: FEED("windows-x86_64") }).calls).toEqual([MAC]);
  });

  test(`${NAME}: a version already released is refused with what to do`, () => {
    const r = release({ tag: "", feed: FEED("windows-x86_64", "darwin-aarch64") });
    expect(r.code).toBe(1);
    expect(r.calls).toEqual([]);
    expect(r.out).toMatch(/already released.*package\.json/i);
  });

  test(`${NAME}: a failed build stops it, and a feed without the Mac is not called released`, () => {
    const win = release({ "fail-build-windows.yml": "" });
    expect(win.code).toBe(1);
    expect(win.calls).toEqual([TAG, WINDOWS]);
    const mac = release({ "no-mac-entry": "" });
    expect(mac.code).toBe(1);
    expect(mac.out).not.toContain("is released");
  });

  test(`${NAME}: the workflow is manual, runs from main only, and may only write tags and start builds`, () => {
    const text = readFileSync(WF, "utf8");
    const wf = parseWorkflow(text) as unknown as { on: object; permissions: object; jobs: Record<string, { if?: string; permissions?: object }> };
    expect(Object.keys(wf.on)).toEqual(["workflow_dispatch"]);
    expect(wf.permissions).toEqual({ contents: "read" });
    const [job] = Object.values(wf.jobs);
    expect(job.if).toBe("github.ref == 'refs/heads/main'");
    expect(job.permissions).toEqual({ contents: "write", actions: "write" });
    expect(text).not.toMatch(/secrets\./);
    expect(text).toContain("scripts/release.sh");
  });
});
