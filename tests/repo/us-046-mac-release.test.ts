// Session 31 (Alfian, 14 December 2026: "get the remote update done for both windows and mac"):
// the macOS release run adds a `darwin-aarch64` entry to the release's latest.json, which the
// Windows release wrote. The merge is pure (src/updates/release.ts) and run by the release script
// (release-cli.ts) as the macOS workflow runs it. Versions are fixtures, never the project's own.
import { afterEach, describe, expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildFeed, MAC_UPDATER_TARGET, macArchiveFileName, mergePlatform, tauriMacArchiveFileName } from "../../src/updates/release";

const CLI = resolve("src/updates/release-cli.ts");
const VERSION = "7.3.11";
const FEED_URL = "https://github.com/mdalfianahmad/revamp-presenter/releases/latest/download/latest.json";
const WINDOWS_ENTRY = { signature: "d2luZG93cyBzaWduYXR1cmUK", url: `https://github.com/mdalfianahmad/revamp-presenter/releases/download/v${VERSION}/Revamp-Presenter_${VERSION}_x64-setup.exe` };
const MAC_ARCHIVE = `Revamp-Presenter_${VERSION}_aarch64.app.tar.gz`;
const MAC_URL = `https://github.com/mdalfianahmad/revamp-presenter/releases/download/v${VERSION}/${MAC_ARCHIVE}`;

/** The Windows release's latest.json, exactly as `release-cli.ts feed` writes it. */
const windowsFeedText = () =>
  `${JSON.stringify(buildFeed({ version: VERSION, notes: `Revamp Presenter ${VERSION}`, date: "2026-12-14T08:00:00Z", url: WINDOWS_ENTRY.url, signature: WINDOWS_ENTRY.signature }), null, 2)}\n`;

const temps: string[] = [];
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true });
});

/** A temporary project with package.json at `version` and the real tauri.conf.json. */
function project(version = VERSION): string {
  const root = mkdtempSync(join(tmpdir(), "s31-mac-"));
  temps.push(root);
  mkdirSync(join(root, "src-tauri"));
  copyFileSync("src-tauri/tauri.conf.json", join(root, "src-tauri/tauri.conf.json"));
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as Record<string, unknown>;
  writeFileSync(join(root, "package.json"), `${JSON.stringify({ ...pkg, version }, null, 2)}\n`);
  return root;
}

function cli(args: string[], cwd: string) {
  return spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", CLI, ...args], { cwd, encoding: "utf8" });
}

describe("US-046-AC7 the macOS update archive and the merged feed", () => {
  test("US-046-AC7: the update archive is Tauri's .app.tar.gz, published with the version and no spaces", () => {
    expect(tauriMacArchiveFileName("Revamp Presenter")).toBe("Revamp Presenter.app.tar.gz");
    expect(macArchiveFileName("Revamp Presenter", "0.0.2")).toBe("Revamp-Presenter_0.0.2_aarch64.app.tar.gz");
    expect(MAC_UPDATER_TARGET).toBe("darwin-aarch64");
  });

  test("US-046-AC7: merging adds darwin-aarch64 and keeps the Windows entry and every other field as they were", () => {
    const before = JSON.parse(windowsFeedText()) as Record<string, unknown> & { platforms: Record<string, unknown> };
    const merged = mergePlatform(windowsFeedText(), { version: VERSION, target: MAC_UPDATER_TARGET, url: MAC_URL, signature: "bWFjIHNpZ25hdHVyZQ==" });
    expect(Object.keys(merged.platforms).sort()).toEqual(["darwin-aarch64", "windows-x86_64"]);
    expect(JSON.stringify(merged.platforms["windows-x86_64"])).toBe(JSON.stringify(before.platforms["windows-x86_64"]));
    expect(merged.platforms["windows-x86_64"]).toEqual(WINDOWS_ENTRY);
    expect(merged.platforms["darwin-aarch64"]).toEqual({ signature: "bWFjIHNpZ25hdHVyZQ==", url: MAC_URL });
    const { platforms: _p, ...rest } = merged;
    const { platforms: _q, ...restBefore } = before;
    expect(rest).toEqual(restBefore);
    // Pure: the input text is not touched, and a second run replaces the Mac entry, not adds one.
    const again = mergePlatform(JSON.stringify(merged), { version: VERSION, target: MAC_UPDATER_TARGET, url: MAC_URL, signature: "bmV3" });
    expect(Object.keys(again.platforms).sort()).toEqual(["darwin-aarch64", "windows-x86_64"]);
    expect(again.platforms["darwin-aarch64"].signature).toBe("bmV3");
    expect(again.platforms["windows-x86_64"]).toEqual(WINDOWS_ENTRY);
  });

  test("US-046-AC7: the merge refuses a feed of another version, a malformed feed and an empty signature", () => {
    const entry = { version: VERSION, target: MAC_UPDATER_TARGET, url: MAC_URL, signature: "c2ln" };
    expect(() => mergePlatform(windowsFeedText(), { ...entry, version: "7.3.12" })).toThrow(/7\.3\.11.*7\.3\.12|7\.3\.12.*7\.3\.11/);
    for (const bad of ["", "{}", "[]", "<html>", JSON.stringify({ version: VERSION, platforms: { "windows-x86_64": { url: "x" } } })]) {
      expect(() => mergePlatform(bad, entry), bad).toThrow();
    }
    expect(() => mergePlatform(windowsFeedText(), { ...entry, signature: "" })).toThrow();
    expect(() => mergePlatform(windowsFeedText(), { ...entry, target: "" })).toThrow();
  });
});

describe("US-046-AC7 the release script as the macOS workflow runs it", () => {
  test("US-046-AC7: rename-mac-archive moves the signed archive and its .sig next to the disk image, named with the version", () => {
    const root = project();
    const macos = join(root, "bundle/macos");
    const dmg = join(root, "bundle/dmg");
    mkdirSync(macos, { recursive: true });
    mkdirSync(dmg, { recursive: true });
    writeFileSync(join(macos, "Revamp Presenter.app.tar.gz"), "archive");
    writeFileSync(join(macos, "Revamp Presenter.app.tar.gz.sig"), "c2lnbmF0dXJl");
    const r = cli(["rename-mac-archive", macos, dmg], root);
    expect(r.status, r.stderr).toBe(0);
    expect(readdirSync(dmg).sort()).toEqual([MAC_ARCHIVE, `${MAC_ARCHIVE}.sig`]);
    expect(readFileSync(join(dmg, MAC_ARCHIVE), "utf8")).toBe("archive");
    expect(readFileSync(join(dmg, `${MAC_ARCHIVE}.sig`), "utf8")).toBe("c2lnbmF0dXJl");
  });

  test("US-046-AC7: with no archive (no signing key) rename-mac-archive says so and succeeds; an archive without its .sig fails", () => {
    const root = project();
    const macos = join(root, "macos");
    const dmg = join(root, "dmg");
    mkdirSync(macos);
    mkdirSync(dmg);
    const none = cli(["rename-mac-archive", macos, dmg], root);
    expect(none.status, none.stderr).toBe(0);
    expect(none.stdout).toMatch(/no update archive/i);
    expect(readdirSync(dmg)).toEqual([]);
    writeFileSync(join(macos, "Revamp Presenter.app.tar.gz"), "archive");
    const unsigned = cli(["rename-mac-archive", macos, dmg], root);
    expect(unsigned.status).not.toBe(0);
    expect(readdirSync(dmg)).toEqual([]);
  });

  test("US-046-AC7: merge-platform writes latest.json with darwin-aarch64 added and the Windows entry unchanged", () => {
    const root = project();
    const release = join(root, "release");
    mkdirSync(release);
    writeFileSync(join(release, MAC_ARCHIVE), "archive");
    writeFileSync(join(release, `${MAC_ARCHIVE}.sig`), "bWFjIHNpZ25hdHVyZQ==\n");
    const feedIn = join(root, "feed-in.json");
    writeFileSync(feedIn, windowsFeedText());
    const out = join(root, "out/latest.json");
    const r = cli(["merge-platform", feedIn, release, "--out", out], root);
    expect(r.status, r.stderr).toBe(0);
    const merged = JSON.parse(readFileSync(out, "utf8")) as { version: string; platforms: Record<string, { url: string; signature: string }> };
    expect(merged.version).toBe(VERSION);
    expect(JSON.stringify(merged.platforms["windows-x86_64"])).toBe(JSON.stringify(JSON.parse(windowsFeedText()).platforms["windows-x86_64"]));
    expect(merged.platforms["darwin-aarch64"]).toEqual({ url: MAC_URL, signature: "bWFjIHNpZ25hdHVyZQ==" });
    // The downloaded feed is left as it was.
    expect(readFileSync(feedIn, "utf8")).toBe(windowsFeedText());
  });

  test("US-046-AC7: merge-platform skips, saying why, when the release has no latest.json or there is no signed archive; it fails on another version", () => {
    const root = project();
    const release = join(root, "release");
    mkdirSync(release);
    const out = join(root, "out/latest.json");
    // No latest.json on the release (Windows was built without the key).
    writeFileSync(join(release, MAC_ARCHIVE), "archive");
    writeFileSync(join(release, `${MAC_ARCHIVE}.sig`), "c2ln");
    const noFeed = cli(["merge-platform", join(root, "missing.json"), release, "--out", out], root);
    expect(noFeed.status, noFeed.stderr).toBe(0);
    expect(noFeed.stdout).toMatch(/no latest\.json/i);
    expect(existsSync(out)).toBe(false);
    // No signed archive (the Mac was built without the key).
    const feedIn = join(root, "feed-in.json");
    writeFileSync(feedIn, windowsFeedText());
    rmSync(join(release, `${MAC_ARCHIVE}.sig`));
    const noSig = cli(["merge-platform", feedIn, release, "--out", out], root);
    expect(noSig.status, noSig.stderr).toBe(0);
    expect(noSig.stdout).toMatch(/no signed update archive/i);
    expect(existsSync(out)).toBe(false);
    // The release's feed names another version: the job fails, nothing written.
    writeFileSync(join(release, `${MAC_ARCHIVE}.sig`), "c2ln");
    const other = project("7.3.12");
    const otherRelease = join(other, "release");
    mkdirSync(otherRelease);
    writeFileSync(join(otherRelease, "Revamp-Presenter_7.3.12_aarch64.app.tar.gz"), "archive");
    writeFileSync(join(otherRelease, "Revamp-Presenter_7.3.12_aarch64.app.tar.gz.sig"), "c2ln");
    const mismatch = cli(["merge-platform", feedIn, otherRelease, "--out", out], other);
    expect(mismatch.status).not.toBe(0);
    expect(existsSync(out)).toBe(false);
    expect(FEED_URL).toBe(JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).plugins.updater.endpoints[0]);
  });
});
