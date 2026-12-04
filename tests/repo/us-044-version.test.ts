// US-044: the Windows installer is named with the version, and the version has one source.
// Tests use fixture versions and a temporary copy of the project, never the current version as a
// literal (US-045-AC9, CLAUDE.md).
import { afterEach, describe, expect, test } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { installerFileName, releaseAssetUrl, resolveAppVersion, tauriInstallerFileName } from "../../src/updates/release";
import { jobRuns, readReleaseWorkflow, stepsThatRun } from "../harness/release-workflow";

const CLI = resolve("src/updates/release-cli.ts");
const FIXTURE_VERSION = "7.3.11";

const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>;
const current = () => readJson("package.json").version as string;

const temps: string[] = [];
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true });
});

/** A temporary copy of the files that hold or read the version, with package.json bumped. */
function bumpedCopy(version: string): string {
  const root = mkdtempSync(join(tmpdir(), "us-044-"));
  temps.push(root);
  mkdirSync(join(root, "src-tauri"));
  copyFileSync("src-tauri/tauri.conf.json", join(root, "src-tauri/tauri.conf.json"));
  copyFileSync("src-tauri/Cargo.toml", join(root, "src-tauri/Cargo.toml"));
  const pkg = readJson("package.json");
  writeFileSync(join(root, "package.json"), `${JSON.stringify({ ...pkg, version }, null, 2)}\n`);
  return root;
}

/** Run the release script as the workflow does: `node --experimental-strip-types <cli> ...`. */
function cli(args: string[], cwd: string) {
  return spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", CLI, ...args], { cwd, encoding: "utf8" });
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (["node_modules", "target", "gen", "dist", ".git", "test-results", "playwright-report"].includes(n)) return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("US-044 one version, one installer", () => {
  test("US-044-AC2: bumping the version in a temporary copy changes the installer name, the About card version and the update feed together", () => {
    const before = current();
    expect(FIXTURE_VERSION).not.toBe(before);
    const root = bumpedCopy(FIXTURE_VERSION);
    const conf = readJson(join(root, "src-tauri/tauri.conf.json"));

    // The app version (what the About card and the updater read at run time: Tauri's
    // `package_info().version`) is resolved by Tauri from tauri.conf.json `version`, which names
    // package.json; the Rust test `us_044_ac2_*` in src-tauri/src/lifecycle.rs checks the real build.
    expect(conf.version).toBe("../package.json");
    expect(resolveAppVersion(conf, (rel) => readJson(join(root, "src-tauri", rel)))).toBe(FIXTURE_VERSION);

    // Installer name, as the Windows build job names it.
    const name = cli(["installer-name"], root);
    expect(name.stderr).toBe("");
    expect(name.stdout.trim()).toBe(`Revamp-Presenter_${FIXTURE_VERSION}_x64-setup.exe`);

    // Update feed, as the release job writes it.
    const nsis = join(root, "nsis");
    mkdirSync(nsis);
    writeFileSync(join(nsis, `Revamp-Presenter_${FIXTURE_VERSION}_x64-setup.exe`), "MZ");
    writeFileSync(join(nsis, `Revamp-Presenter_${FIXTURE_VERSION}_x64-setup.exe.sig`), "c2lnbmF0dXJl");
    const feed = cli(["feed", nsis, "--date", "2026-12-04T08:00:00Z"], root);
    expect(feed.status, feed.stderr).toBe(0);
    const latest = readJson(join(nsis, "latest.json"));
    expect(latest.version).toBe(FIXTURE_VERSION);
    expect((latest.platforms as Record<string, { url: string }>)["windows-x86_64"].url).toBe(
      `https://github.com/mdalfianahmad/revamp-presenter/releases/download/v${FIXTURE_VERSION}/Revamp-Presenter_${FIXTURE_VERSION}_x64-setup.exe`,
    );
    // The bump touched one value (package.json) and all three followed; tauri.conf.json and the
    // Rust crate version were copied unchanged (the crate version is read by none of them).
  });

  test("US-044-AC2: the version appears as a value only in package.json (no second copy in config, workflows or source)", () => {
    const version = current();
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    const literal = new RegExp(`["'\`]v?${version.replace(/\./g, "\\.")}["'\`]`);
    const holders = [...walk("src"), ...walk(".github"), "src-tauri/tauri.conf.json", "index.html", "audience.html", "vite.config.ts"]
      .filter((p) => /\.(ts|tsx|js|mjs|json|ya?ml|html)$/.test(p))
      .filter((p) => literal.test(readFileSync(p, "utf8")));
    expect(holders).toEqual([]);
  });

  test("US-044-AC2: the version source is checked (numbers only, MAJOR.MINOR.PATCH)", () => {
    const read = (version: unknown) => () => resolveAppVersion({ version: "../package.json" }, () => ({ version }));
    expect(read("1.4.0")()).toBe("1.4.0");
    for (const bad of ["1.4", "1.4.0-beta.1", "v1.4.0", "01.4.0", "", 140, undefined]) expect(read(bad), String(bad)).toThrow();
    expect(resolveAppVersion({ version: "2.0.1" }, () => ({}))).toBe("2.0.1");
    expect(() => resolveAppVersion({}, () => ({}))).toThrow();
  });

  test("US-044-AC1: the Windows build job renames Tauri's NSIS installer to one .exe named with the version", () => {
    expect(tauriInstallerFileName("Revamp Presenter", "0.0.2")).toBe("Revamp Presenter_0.0.2_x64-setup.exe");
    expect(installerFileName("Revamp Presenter", "0.0.2")).toBe("Revamp-Presenter_0.0.2_x64-setup.exe");
    const root = bumpedCopy("0.0.2");
    const nsis = join(root, "bundle/nsis");
    mkdirSync(nsis, { recursive: true });
    writeFileSync(join(nsis, "Revamp Presenter_0.0.2_x64-setup.exe"), "MZ installer");
    const done = cli(["rename-installer", nsis], root);
    expect(done.status, done.stderr).toBe(0);
    expect(readdirSync(nsis)).toEqual(["Revamp-Presenter_0.0.2_x64-setup.exe"]);
    expect(readFileSync(join(nsis, "Revamp-Presenter_0.0.2_x64-setup.exe"), "utf8")).toBe("MZ installer");
  });

  test("US-044-AC1: renaming fails (the job fails) unless there is exactly one installer of this version", () => {
    const root = bumpedCopy("0.0.2");
    const none = join(root, "none");
    mkdirSync(none);
    expect(cli(["rename-installer", none], root).status).not.toBe(0);
    const two = join(root, "two");
    mkdirSync(two);
    writeFileSync(join(two, "Revamp Presenter_0.0.2_x64-setup.exe"), "a");
    writeFileSync(join(two, "Revamp Presenter_0.0.1_x64-setup.exe"), "b");
    expect(cli(["rename-installer", two], root).status).not.toBe(0);
    expect(readdirSync(two).sort()).toEqual(["Revamp Presenter_0.0.1_x64-setup.exe", "Revamp Presenter_0.0.2_x64-setup.exe"]);
    const other = join(root, "other");
    mkdirSync(other);
    writeFileSync(join(other, "Revamp Presenter_0.0.1_x64-setup.exe"), "a");
    const wrong = cli(["rename-installer", other], root);
    expect(wrong.status).not.toBe(0);
    expect(wrong.stderr).toContain("0.0.2");
    expect(readdirSync(other)).toEqual(["Revamp Presenter_0.0.1_x64-setup.exe"]);
  });

  test("US-044-AC1: on a tag and on a manual run, the Windows job builds NSIS, names the installer and uploads it, with or without the updater key", () => {
    const wf = readReleaseWorkflow();
    const job = wf.jobs.installer;
    expect(job["runs-on"]).toMatch(/^windows-/);
    for (const ref of ["refs/tags/v0.0.2", "refs/heads/main"]) {
      for (const keyPresent of [false, true]) {
        const ran = stepsThatRun(job, { ref, keyPresent });
        const builds = ran.filter((s) => /tauri build/.test(s.run ?? ""));
        expect(builds, `${ref} key=${keyPresent}: one build step`).toHaveLength(1);
        expect(builds[0].run).toMatch(/--bundles nsis\b/);
        const rename = ran.findIndex((s) => /release-cli\.ts rename-installer src-tauri\/target\/release\/bundle\/nsis\b/.test(s.run ?? ""));
        expect(rename, "rename step runs").toBeGreaterThan(ran.indexOf(builds[0]));
        const upload = ran.findIndex((s) => s.uses?.startsWith("actions/upload-artifact@"));
        expect(upload, "upload runs after the rename").toBeGreaterThan(rename);
        expect(String(ran[upload].with?.path)).toMatch(/bundle\/nsis\/\*\.exe/);
      }
    }
  });

  test("US-044-AC1: the installer is per-user and embeds the WebView2 bootstrapper (PRD 8.6)", () => {
    const conf = readJson("src-tauri/tauri.conf.json") as { bundle: { windows?: { nsis?: { installMode?: string }; webviewInstallMode?: { type?: string } } } };
    expect(conf.bundle.windows?.nsis?.installMode).toBe("currentUser");
    expect(conf.bundle.windows?.webviewInstallMode?.type).toBe("embedBootstrapper");
  });

  test("US-044-AC1: release asset links are built from the configured feed URL", () => {
    const feed = "https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json";
    expect(releaseAssetUrl(feed, "1.4.1", "Revamp-Presenter_1.4.1_x64-setup.exe")).toBe(
      "https://github.com/mdalfianahmad/revamp-presenter/releases/download/v1.4.1/Revamp-Presenter_1.4.1_x64-setup.exe",
    );
    expect(() => releaseAssetUrl("https://example.test/feed.json", "1.4.1", "x.exe")).toThrow();
  });

  test("US-044-AC1: the release job runs only for a version tag that matches the version", () => {
    const wf = readReleaseWorkflow();
    expect(jobRuns(wf.jobs.release, { ref: "refs/tags/v0.0.2", keyPresent: true })).toBe(true);
    expect(jobRuns(wf.jobs.release, { ref: "refs/heads/main", keyPresent: true })).toBe(false);
    const root = bumpedCopy("0.0.2");
    expect(cli(["check-tag", "v0.0.2"], root).status).toBe(0);
    expect(cli(["check-tag", "v0.0.3"], root).status).not.toBe(0);
    expect(execFileSync("git", ["ls-files", ".github/workflows"], { encoding: "utf8" })).toContain("build-windows.yml");
    expect(existsSync("docs/RELEASE.md")).toBe(true);
  });
});
