// US-046-AC4: the updater private key is in no repository file, log or workflow output; the
// Windows workflow (and since session 31 the macOS workflow, which signs the Mac update archive)
// reads it only from the Actions secret. The workflow is read as data and its
// steps evaluated with and without the secret (tests/harness/release-workflow.ts).
import { describe, expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { parse } from "yaml";
import { MAC_WORKFLOW_PATH, readReleaseWorkflow, secretLeaks, SIGNING_SECRETS, stepsThatRun, WORKFLOW_PATH, type ReleaseWorkflow } from "../harness/release-workflow";

// Built at run time so this file does not contain the markers it looks for.
const words = (...w: string[]) => w.join(" ");
const KEY_MARKERS = [
  words("rsign", "encrypted", "secret", "key"),
  words("minisign", "encrypted", "secret", "key"),
  Buffer.from(words("untrusted", "comment:", "rsign", "encrypted")).toString("base64").slice(0, 40),
  Buffer.from(words("untrusted", "comment:", "minisign", "encrypted")).toString("base64").slice(0, 40),
  ["-----BEGIN", "PRIVATE KEY-----"].join(" "),
  ["-----BEGIN", "ENCRYPTED PRIVATE KEY-----"].join(" "),
];

function trackedTextFiles(): string[] {
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
    .split("\0")
    .filter((p) => p && !p.startsWith("data/") && !p.startsWith("assets/"))
    .filter((p) => {
      try {
        return statSync(p).isFile() && statSync(p).size < 5_000_000;
      } catch {
        return false;
      }
    });
}

describe("US-046-AC4 the updater private key stays a secret", () => {
  test("US-046-AC4: the workflow reads the key only from the Actions secret, never in a script, input or condition", () => {
    // Session 31: the macOS workflow signs the Mac update archive under the same rules.
    for (const path of [WORKFLOW_PATH, MAC_WORKFLOW_PATH]) {
      const text = readFileSync(path, "utf8");
      expect(secretLeaks(readReleaseWorkflow(text)), path).toEqual([]);
      // The secrets are read in exactly three places: the presence check and the signed build's env.
      expect(text.match(/secrets\.TAURI_SIGNING_PRIVATE_KEY\b(?!_)/g), path).toHaveLength(2);
      expect(text.match(/secrets\.TAURI_SIGNING_PRIVATE_KEY_PASSWORD\b/g), path).toHaveLength(1);
    }
    // No other workflow reads them.
    for (const f of execFileSync("git", ["ls-files", ".github/workflows"], { encoding: "utf8" }).split("\n").filter(Boolean)) {
      if (f === WORKFLOW_PATH || f === MAC_WORKFLOW_PATH) continue;
      expect(readFileSync(f, "utf8"), f).not.toMatch(/TAURI_SIGNING|secrets\./);
    }
  });

  test("US-046-AC4: without the secret the build still runs and uploads an installer (no signature); with it, the build signs", () => {
    const job = readReleaseWorkflow().jobs.installer;
    for (const ref of ["refs/tags/v0.0.2", "refs/heads/main"]) {
      const absent = stepsThatRun(job, { ref, keyPresent: false });
      const builds = absent.filter((s) => /tauri build/.test(s.run ?? ""));
      expect(builds).toHaveLength(1);
      expect(builds[0].env ?? {}, "no secret passed when absent").toEqual({});
      expect(builds[0].run).not.toMatch(/createUpdaterArtifacts/);
      const upload = absent.find((s) => s.uses?.startsWith("actions/upload-artifact@"))!;
      expect(String(upload.with?.path)).toMatch(/bundle\/nsis\/\*\.exe(\s|$)/);
      expect(upload.with?.["if-no-files-found"]).toBe("error");

      const present = stepsThatRun(job, { ref, keyPresent: true });
      const signed = present.filter((s) => /tauri build/.test(s.run ?? ""));
      expect(signed).toHaveLength(1);
      expect(signed[0].run).toContain(`--config '{"bundle":{"createUpdaterArtifacts":true}}'`);
      expect(Object.keys(signed[0].env ?? {}).sort()).toEqual([...SIGNING_SECRETS].sort());
    }
    // The app config leaves updater artefacts off, so a build without the key never needs it.
    const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as { bundle: { createUpdaterArtifacts?: unknown } };
    expect(conf.bundle.createUpdaterArtifacts).toBe(false);
  });

  test("US-046-AC4: macOS: without the secret the build still makes and uploads the disk image (no update archive); with it, only the signed build step gets the key", () => {
    const job = readReleaseWorkflow(readFileSync(MAC_WORKFLOW_PATH, "utf8")).jobs.app;
    for (const tag of ["v0.0.2", ""]) {
      const absent = stepsThatRun(job, { ref: "refs/heads/main", keyPresent: false, tag });
      const builds = absent.filter((s) => /tauri build/.test(s.run ?? ""));
      expect(builds).toHaveLength(1);
      expect(builds[0].env ?? {}, "no secret passed when absent").toEqual({ APPLE_SIGNING_IDENTITY: "-" });
      expect(builds[0].run).not.toMatch(/createUpdaterArtifacts/);
      const upload = absent.find((s) => s.uses?.startsWith("actions/upload-artifact@"))!;
      expect(String(upload.with?.path)).toMatch(/bundle\/dmg\/\*\.dmg(\s|$)/);
      expect(upload.with?.["if-no-files-found"]).toBe("error");

      const present = stepsThatRun(job, { ref: "refs/heads/main", keyPresent: true, tag });
      const signed = present.filter((s) => /tauri build/.test(s.run ?? ""));
      expect(signed).toHaveLength(1);
      expect(signed[0].run).toContain(`--config '{"bundle":{"createUpdaterArtifacts":true}}'`);
      expect(Object.keys(signed[0].env ?? {}).sort()).toEqual(["APPLE_SIGNING_IDENTITY", ...SIGNING_SECRETS].sort());
      // Only that one step of the whole workflow gets the key.
      const all = Object.values(readReleaseWorkflow(readFileSync(MAC_WORKFLOW_PATH, "utf8")).jobs).flatMap((j) => j.steps);
      expect(all.filter((s) => Object.keys(s.env ?? {}).some((k) => (SIGNING_SECRETS as readonly string[]).includes(k)))).toEqual([signed[0]]);
    }
  });

  test("US-046-AC4: the leak check goes red for a workflow that exposes the key", () => {
    const base = readReleaseWorkflow();
    const variant = (edit: (wf: ReleaseWorkflow) => void) => {
      const wf = structuredClone(base);
      edit(wf);
      return secretLeaks(wf);
    };
    const step = (wf: ReleaseWorkflow) => wf.jobs.installer.steps.find((s) => s.env?.TAURI_SIGNING_PRIVATE_KEY)!;
    expect(variant((wf) => (step(wf).run = 'echo "$TAURI_SIGNING_PRIVATE_KEY" && npx tauri build'))).not.toEqual([]);
    expect(variant((wf) => (step(wf).run = "echo ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}"))).not.toEqual([]);
    expect(variant((wf) => (step(wf).run = "set -x; npx tauri build"))).not.toEqual([]);
    expect(variant((wf) => (wf.env = { KEY: "${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}" }))).not.toEqual([]);
    expect(variant((wf) => (step(wf).env = { OTHER: "${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}" }))).not.toEqual([]);
    expect(variant((wf) => (wf.jobs.release.steps[0].with = { token: "${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}" }))).not.toEqual([]);
    expect(secretLeaks(parse("on: push\njobs: {}\n") as ReleaseWorkflow)).toEqual([]);
    // Session 31: the same check reads the macOS workflow.
    const mac = readReleaseWorkflow(readFileSync(MAC_WORKFLOW_PATH, "utf8"));
    const macStep = (wf: ReleaseWorkflow) => wf.jobs.app.steps.find((s) => s.env?.TAURI_SIGNING_PRIVATE_KEY);
    expect(macStep(mac), "the macOS workflow has a signed build step").toBeDefined();
    const macVariant = structuredClone(mac);
    macStep(macVariant)!.run = 'echo "$TAURI_SIGNING_PRIVATE_KEY_PASSWORD"; npx tauri build';
    expect(secretLeaks(macVariant)).not.toEqual([]);
  });

  test("US-046-AC4: no repository file holds a private key, and the app never reads the signing variables", () => {
    const files = trackedTextFiles();
    expect(files.length).toBeGreaterThan(100);
    const holding = files.filter((f) => {
      const text = readFileSync(f, "latin1");
      return KEY_MARKERS.some((m) => text.includes(m));
    });
    expect(holding).toEqual([]);
    // The app's sources never name the signing variables: only the build tool reads them.
    const sources = files.filter((f) => /^(src|src-tauri\/src|src-tauri\/core\/src)\/.*\.(ts|tsx|rs)$/.test(f));
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.filter((f) => readFileSync(f, "utf8").includes("TAURI_SIGNING"))).toEqual([]);
    // The marker check works.
    expect(KEY_MARKERS.some((m) => `x ${words("rsign", "encrypted", "secret", "key")} y`.includes(m))).toBe(true);
  });
});
