import { describe, expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  cancelsOlderRunOnSameBranch, parseWorkflow, runnerOs, SKIP_CI_MARKER, triggers, type GitEvent, type Workflow,
} from "../harness/workflows";

const DIR = ".github/workflows";
const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f)) : [];
const workflows: Record<string, Workflow> = Object.fromEntries(
  files.map((f) => [f, parseWorkflow(readFileSync(join(DIR, f), "utf8"))]),
);
const started = (event: GitEvent) => Object.keys(workflows).filter((f) => triggers(workflows[f], event)).sort();

const DOCS_ONLY_CHANGES = [
  ["README.md"], ["NOTES.md", "SPIKES.md"], ["docs/TARGETS.md"], ["docs/sub/x.png"], ["design/Main.dc.html"],
  ["prompts/S2-config-navigation.md"], ["src/presenting/README.md"], ["README.md", "docs/a.md", "design/b.html", "prompts/c.md"],
];
const CODE_CHANGES = [["src/host/main.tsx"], ["package.json"], ["src-tauri/src/lib.rs"], ["README.md", "tests/x.test.ts"], [".github/workflows/test.yml"]];

describe("CI workflows", () => {
  test("US-006-AC6: the three workflow files exist and each parses with on: and concurrency", () => {
    expect(files.sort()).toEqual(["build-macos.yml", "build-windows.yml", "test.yml"]);
    for (const wf of Object.values(workflows)) {
      expect(Object.keys(wf.on).length).toBeGreaterThan(0);
      expect(wf.concurrency).toBeDefined();
    }
  });

  test("US-006-AC1: a push changing only *.md, docs/**, design/** or prompts/** starts no workflow", () => {
    for (const changed of DOCS_ONLY_CHANGES) {
      for (const branch of ["main", "session/2-config", "claude/x"]) {
        expect(started({ kind: "push", branch, files: changed }), `${branch}: ${changed}`).toEqual([]);
      }
      expect(started({ kind: "pull_request", files: changed }), `PR: ${changed}`).toEqual([]);
    }
  });

  test("US-006-AC1: a push to main that changes code does start the test workflow (the filter is not too wide)", () => {
    for (const changed of CODE_CHANGES) expect(started({ kind: "push", branch: "main", files: changed })).toEqual(["test.yml"]);
  });

  test("US-006-AC2: a pull request runs the Linux test job only", () => {
    for (const changed of CODE_CHANGES) expect(started({ kind: "pull_request", files: changed })).toEqual(["test.yml"]);
    expect(runnerOs(workflows["test.yml"]).every((os) => /^ubuntu-/.test(os))).toBe(true);
    for (const [f, wf] of Object.entries(workflows)) {
      if (f !== "test.yml") expect(Object.keys(wf.on).filter((e) => e.startsWith("pull_request")), f).toEqual([]);
    }
  });

  test("US-006-AC3: the Windows build runs only on a v*.*.* tag or a manual run, and uploads the installer", () => {
    const win = workflows["build-windows.yml"];
    expect(Object.keys(win.on).sort()).toEqual(["push", "workflow_dispatch"]);
    expect(runnerOs(win).every((os) => /^windows-/.test(os))).toBe(true);
    for (const tag of ["v0.1.0", "v1.2.3", "v10.20.30"]) expect(started({ kind: "push", tag, files: ["README.md"] })).toContain("build-windows.yml");
    for (const tag of ["0.1.0", "release-1", "vnext"]) expect(started({ kind: "push", tag, files: ["src/a.ts"] })).not.toContain("build-windows.yml");
    for (const branch of ["main", "v1.2.3"]) expect(started({ kind: "push", branch, files: ["src/a.ts"] })).not.toContain("build-windows.yml");
    expect(started({ kind: "pull_request", files: ["src/a.ts"] })).not.toContain("build-windows.yml");
    const steps = Object.values(win.jobs).flatMap((j) => j.steps ?? []);
    const upload = steps.find((s) => s.uses?.startsWith("actions/upload-artifact@"));
    expect(upload, "an upload-artifact step").toBeDefined();
    expect(String(upload!.with?.path)).toMatch(/bundle\/nsis\/\*\.exe/);
    expect(upload!.with?.["if-no-files-found"]).toBe("error");
  });

  test("US-006-AC3: the macOS build is manual only (off by default)", () => {
    expect(Object.keys(workflows["build-macos.yml"].on)).toEqual(["workflow_dispatch"]);
  });

  // No PRD criterion: Alfian's request, 4 December 2026 (NOTES.md "Decisions for Alfian").
  // An Apple Silicon app with no valid signature is reported as "damaged" and has no Open Anyway.
  // An ad-hoc signature ("-") needs no Apple account or secret and keeps Open Anyway available.
  test("macOS build: the app is ad-hoc signed and the signature is checked before upload", () => {
    const steps = Object.values(workflows["build-macos.yml"].jobs).flatMap((j) => j.steps ?? []);
    const build = steps.find((s) => String(s.run ?? "").includes("tauri build"));
    expect(build, "a tauri build step").toBeDefined();
    expect(build!.env?.APPLE_SIGNING_IDENTITY).toBe("-");
    const buildAt = steps.indexOf(build!);
    const verify = steps.findIndex((s) => /codesign --verify/.test(String(s.run ?? "")));
    const upload = steps.findIndex((s) => s.uses?.startsWith("actions/upload-artifact@"));
    expect(verify, "a codesign --verify step").toBeGreaterThan(buildAt);
    expect(verify, "verify runs before upload").toBeLessThan(upload);
    expect(String(steps[verify].run)).toMatch(/Signature=adhoc/);
  });

  // No PRD criterion: Alfian's request, 11 December 2026 (NOTES.md "Decisions for Alfian").
  // Still manual only: a run given a release tag builds that tag and attaches the disk image
  // to that tag's GitHub Release. A run with no tag publishes nothing.
  test("macOS release: a manual run given a tag builds that tag and attaches the disk image to its release", () => {
    type Job = { if?: string; needs?: string | string[]; permissions?: Record<string, string>; steps?: { uses?: string; with?: Record<string, unknown>; run?: string; env?: Record<string, unknown> }[] };
    const wf = workflows["build-macos.yml"] as unknown as { on: { workflow_dispatch: { inputs?: Record<string, { required?: boolean }> } }; permissions?: Record<string, string>; jobs: Record<string, Job> };
    const tag = wf.on.workflow_dispatch?.inputs?.tag;
    expect(tag, "a tag input").toBeDefined();
    expect(tag!.required ?? false, "the tag is optional").toBe(false);

    const jobs = Object.values(wf.jobs);
    const build = jobs.find((j) => j.steps?.some((s) => String(s.run ?? "").includes("tauri build")))!;
    const checkout = build.steps!.find((s) => s.uses?.startsWith("actions/checkout@"))!;
    expect(String(checkout.with?.ref)).toContain("inputs.tag");

    const publishers = jobs.filter((j) => j.steps?.some((s) => /gh release/.test(String(s.run ?? ""))));
    expect(publishers.length, "one publishing job").toBe(1);
    const publish = publishers[0];
    expect(publish.if, "publishes only when a tag was given").toMatch(/inputs\.tag\s*!=\s*''/);
    expect(publish.permissions).toEqual({ contents: "write" });
    expect(String(publish.steps!.map((s) => s.run ?? "").join("\n"))).toMatch(/gh release upload .*\.dmg/);
    // Only the publishing job may write; the build keeps the workflow's read-only default.
    expect(wf.permissions).toEqual({ contents: "read" });
    expect(build.permissions).toBeUndefined();
    // The tag is typed by a person: it reaches a shell only through an environment variable.
    for (const j of jobs) for (const s of j.steps ?? []) expect(String(s.run ?? ""), "no ${{ }} inside a script").not.toMatch(/\$\{\{/);
  });

  test("US-006-AC4: a second push to the same branch cancels the first run", () => {
    for (const [f, wf] of Object.entries(workflows)) expect(cancelsOlderRunOnSameBranch(wf), f).toBe(true);
  });

  test("US-006-AC5: no workflow file and no documented commit convention uses a skip-CI marker", () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        if (["node_modules", ".git", "dist", "target"].includes(n)) return [];
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    const docs = [...walk(".github"), ...walk(".").filter((p) => p.endsWith(".md"))];
    expect(docs.filter((p) => SKIP_CI_MARKER.test(readFileSync(p, "utf8")))).toEqual([]);
    const messages = execFileSync("git", ["log", "--format=%H %B%x00"], { encoding: "utf8" }).split("\0");
    expect(messages.filter((m) => SKIP_CI_MARKER.test(m)).map((m) => m.trim().slice(0, 50))).toEqual([]);
  });

  test("US-006-AC6: the checks go red for workflows that break AC1 to AC4", () => {
    const bad = parseWorkflow(`
on:
  push:
  pull_request:
concurrency:
  group: \${{ github.workflow }}
jobs:
  t: { runs-on: windows-latest }
`);
    expect(triggers(bad, { kind: "push", branch: "main", files: ["README.md"] })).toBe(true);
    expect(triggers(bad, { kind: "pull_request", files: ["docs/a.md"] })).toBe(true);
    expect(runnerOs(bad)).toEqual(["windows-latest"]);
    expect(cancelsOlderRunOnSameBranch(bad)).toBe(false);
    const looseTag = parseWorkflow("on:\n  push:\n    tags: ['v*']\nconcurrency: { group: x, cancel-in-progress: true }\njobs: {}\n");
    expect(triggers(looseTag, { kind: "push", tag: "vnext", files: [] })).toBe(true);
    expect(SKIP_CI_MARKER.test("fix: thing " + "[" + "skip ci" + "]")).toBe(true);
  });
});
