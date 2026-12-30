// US-044: the Windows installer is named with the version, and the version has one source.
// Tests use fixture versions and a temporary copy of the project, never the current version as a
// literal (US-045-AC9, CLAUDE.md).
import { afterEach, describe, expect, test } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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

/**
 * A temporary copy of the whole app crate (src-tauri without its build output, and the data files
 * its bundle resources name), with package.json bumped: enough for cargo to build the app as
 * `run` does from that copy.
 */
function bumpedProjectCopy(version: string): string {
  const root = bumpedCopy(version);
  const skip = new Set([resolve("src-tauri/target"), resolve("src-tauri/gen")]);
  cpSync("src-tauri", join(root, "src-tauri"), { recursive: true, filter: (src) => !skip.has(resolve(src)) });
  cpSync("data", join(root, "data"), { recursive: true });
  // Session 17: the bundle resources also name the Qasidah PDF (tauri-build refuses a missing one).
  cpSync("assets/qasidah", join(root, "assets/qasidah"), { recursive: true });
  cpSync("assets/hadrah", join(root, "assets/hadrah"), { recursive: true });
  return root;
}

/** The Rust test that asks `update_info` (the About card's version) in a built app. */
const ABOUT_CARD_TEST = "us_044_ac2_the_about_card_version_from_update_info_is_the_package_json_version";

/**
 * Build and run that Rust test in the copy. Its own target folder keeps the copy's build apart
 * from the project's (the crates have the same names and relative paths). The folder is in the
 * system temp folder, outside src-tauri/target, so CI's Rust cache does not store a second build;
 * it is reused between local runs, so only the first run compiles the dependencies. The build
 * runs at the lowest CPU priority (`nice`) so the test files running beside it keep their timing.
 */
function aboutCardVersion(root: string) {
  return spawnSync(
    "nice",
    ["-n", "19", "cargo", "test", "--locked", "--manifest-path", join(root, "src-tauri/Cargo.toml"), "--test", "us_044_version", "--", "--exact", ABOUT_CARD_TEST, "--nocapture"],
    { encoding: "utf8", env: { ...process.env, CARGO_TARGET_DIR: join(tmpdir(), "revamp-presenter-us-044-target") }, timeout: 1_500_000, maxBuffer: 64 * 1024 * 1024 },
  );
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
    const root = bumpedProjectCopy(FIXTURE_VERSION);
    // The crate version stays as it is, and differs from the bumped value: an app that showed
    // Cargo.toml's version instead of the one source value would fail below.
    const crateVersion = /^version = "([^"]+)"/m.exec(readFileSync(join(root, "src-tauri/Cargo.toml"), "utf8"))?.[1];
    expect(crateVersion).toBeTruthy();
    expect(crateVersion).not.toBe(FIXTURE_VERSION);

    // About card: the copy is built with cargo, and the Rust test ABOUT_CARD_TEST in
    // src-tauri/tests/us_044_version.rs builds the app as `run` does and asks `update_info` (what
    // the About card shows) as the host window; it prints the answer.
    const about = aboutCardVersion(root);
    expect(about.error).toBeUndefined();
    expect(about.status, about.stderr.slice(-4000)).toBe(0);
    expect(about.stdout).toMatch(/test result: ok\. 1 passed; 0 failed/);
    expect(about.stdout).toContain(`US-044-AC2 about-card-version=${FIXTURE_VERSION}\n`);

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
  }, 1_600_000);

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
