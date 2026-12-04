// US-048: macOS development build guide, and no OS branching outside docs/PLATFORM.md.
import { describe, expect, test } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { osChecksOutside, platformFiles, rustOsChecks, tsOsChecks } from "../harness/os-scan";

const GUIDE = "docs/DEV-MAC.md";

/** The guide's numbered steps under the heading that starts with `heading`: each step's text. */
function stepsUnder(markdown: string, heading: string): string[] {
  const lines = markdown.split("\n");
  const start = lines.findIndex((l) => /^#{2,3} /.test(l) && l.replace(/^#+ /, "").startsWith(heading));
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && /^#{2} /.test(l));
  const body = lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
  return body.split(/\n(?=### Step \d+)/).filter((s) => s.startsWith("### Step"));
}

/** The commands of a step: lines inside its ```sh fences. */
function commands(step: string): string[] {
  const out: string[] = [];
  const fence = /```(?:sh|bash|zsh)\n([\s\S]*?)```/g;
  for (let m = fence.exec(step); m; m = fence.exec(step)) {
    out.push(...m[1].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
  }
  return out;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (["node_modules", "target", "gen", "dist"].includes(n)) return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Every source file of the app: web, Rust shell, pure core, Rust tests and the build script. */
function sourceFiles(): { path: string; text: string }[] {
  const paths = [...walk("src"), ...walk("src-tauri/src"), ...walk("src-tauri/core/src"), ...walk("src-tauri/tests"), "src-tauri/build.rs"];
  return paths.filter((p) => /\.(rs|ts|tsx|js|mjs)$/.test(p)).map((path) => ({ path: path.split("\\").join("/"), text: readFileSync(path, "utf8") }));
}

describe("US-048 macOS development build", () => {
  test("US-048-AC1: the setup guide gives the commands to run in development mode and make a local macOS build, one command per step with expected output", () => {
    expect(existsSync(GUIDE), `${GUIDE} exists`).toBe(true);
    const guide = readFileSync(GUIDE, "utf8");
    // SESSIONS.md: docs/DEV-MAC.md is the macOS part of the setup guide; the guide links it.
    expect(readFileSync("docs/SETUP.md", "utf8").includes("DEV-MAC.md") || guide.includes("SETUP.md")).toBe(true);
    for (const heading of ["Run in development mode", "Make a local macOS build"]) {
      const steps = stepsUnder(guide, heading);
      expect(steps.length, `steps under "${heading}"`).toBeGreaterThan(0);
      for (const step of steps) {
        const title = step.split("\n")[0];
        expect(commands(step), `${title}: exactly one command`).toHaveLength(1);
        expect(step, `${title}: says what it does`).toMatch(/\nWhat it does: \S/);
        expect(step, `${title}: gives the expected output`).toMatch(/\nExpected output:/);
      }
    }
    const all = (heading: string) => stepsUnder(guide, heading).flatMap(commands);
    // The commands are the project's own: npm scripts that exist, the Tauri CLI it installs.
    const scripts = Object.keys((JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> }).scripts);
    expect(scripts).toContain("tauri");
    expect(all("Run in development mode")).toContain("npm ci");
    expect(all("Run in development mode")).toContain("npm run tauri dev");
    expect(all("Make a local macOS build").some((c) => /^npm run tauri build -- --bundles app(,dmg)?$/.test(c))).toBe(true);
    for (const c of [...all("Run in development mode"), ...all("Make a local macOS build")]) {
      const npmRun = /^npm run ([\w:-]+)/.exec(c);
      if (npmRun) expect(scripts, c).toContain(npmRun[1]);
    }
  });

  test("US-048-AC2: no source file branches on the OS except the files listed in docs/PLATFORM.md", () => {
    const allowed = platformFiles(readFileSync("docs/PLATFORM.md", "utf8"));
    expect(allowed.length).toBeGreaterThan(0);
    for (const p of allowed) expect(existsSync(p), `${p} (listed in docs/PLATFORM.md) exists`).toBe(true);
    const files = sourceFiles();
    expect(files.length).toBeGreaterThan(100);
    expect(osChecksOutside(files, allowed)).toEqual([]);
    // The listed files are the ones that do branch (the scan sees their checks).
    const listedWithChecks = files.filter((f) => allowed.includes(f.path) && rustOsChecks(f.text).length > 0).map((f) => f.path);
    expect(listedWithChecks).toContain("src-tauri/src/windows.rs");
  });

  test("US-048-AC2: the scan goes red for an OS check in a file that is not listed", () => {
    const offenders = [
      { path: "src-tauri/src/a.rs", text: "fn a() {}\n#[cfg(target_os = \"macos\")]\nfn b() {}\n" },
      { path: "src-tauri/src/b.rs", text: "let x = if cfg!(windows) { 1 } else { 2 };\n" },
      { path: "src-tauri/src/c.rs", text: "#[cfg(not(unix))]\nfn c() {}\n" },
      { path: "src-tauri/src/d.rs", text: "#[cfg_attr(target_os = \"linux\", allow(dead_code))]\nfn d() {}\n" },
      { path: "src-tauri/src/e.rs", text: "if std::env::consts::OS == \"macos\" {}\n" },
      { path: "src/f.ts", text: "const mac = navigator.platform.startsWith('Mac');\n" },
      { path: "src/g.tsx", text: "if (navigator.userAgent.includes('Windows')) {}\n" },
      { path: "src/h.ts", text: "import { platform } from '@tauri-apps/plugin-os';\n" },
      { path: "src/i.ts", text: "export const win = process.platform === 'win32';\n" },
    ];
    expect(osChecksOutside(offenders, [])).toEqual(["src-tauri/src/a.rs:2", "src-tauri/src/b.rs:1", "src-tauri/src/c.rs:1", "src-tauri/src/d.rs:1", "src-tauri/src/e.rs:1", "src/f.ts:1", "src/g.tsx:1", "src/h.ts:1", "src/i.ts:1"]);
    // Listed, it is allowed; not an OS check, it is not flagged.
    expect(osChecksOutside(offenders.slice(0, 1), ["src-tauri/src/a.rs"])).toEqual([]);
    const fine = [
      { path: "src-tauri/src/main.rs", text: "#![cfg_attr(not(debug_assertions), windows_subsystem = \"windows\")]\n#[cfg(test)]\nmod t {}\n" },
      { path: "src/j.ts", text: "const windows = 2; // the windows of the app\n" },
    ];
    expect(osChecksOutside(fine, [])).toEqual([]);
    expect(rustOsChecks("#[cfg(any(test, feature = \"x\"))]\n")).toEqual([]);
    expect(tsOsChecks("const p = config.platform;\n")).toEqual([]);
  });
});
