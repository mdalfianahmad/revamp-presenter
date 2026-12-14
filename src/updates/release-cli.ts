/**
 * Release script for the Windows and macOS workflows (.github/workflows/build-windows.yml,
 * build-macos.yml). Run from the
 * repository root with `node --experimental-strip-types src/updates/release-cli.ts <command>`.
 * Not part of the app bundle. It reads the version from its one source (package.json, through
 * tauri.conf.json) and the feed URL from tauri.conf.json. It never reads a key: the signature is
 * the `.sig` file Tauri writes when the workflow had the signing secret.
 *
 *   installer-name              print the published installer file name
 *   rename-installer <dir>      rename Tauri's NSIS installer (and its .sig) to that name
 *   feed <dir> --date <iso>     write <dir>/latest.json when the installer is signed
 *   check-tag <tag>             fail unless <tag> is v<version>
 *   rename-mac-archive <from> <to>
 *                               move Tauri's macOS update archive (and its .sig) from <from> to
 *                               <to>, named with the version; says so when there is none (no key)
 *   merge-platform <feed> <dir> --out <file>
 *                               write <file>: the release's latest.json <feed> with this version's
 *                               darwin-aarch64 entry (the archive in <dir>) added; says so and
 *                               writes nothing when <feed> or the signed archive is missing
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  buildFeed, installerFileName, MAC_UPDATER_TARGET, macArchiveFileName, mergePlatform, releaseAssetUrl, resolveAppVersion, tauriInstallerFileName,
  tauriMacArchiveFileName,
} from "./release.ts";

interface TauriConf {
  productName?: string;
  version?: unknown;
  plugins?: { updater?: { endpoints?: string[] } };
}

function project() {
  const confPath = resolve("src-tauri/tauri.conf.json");
  const conf = JSON.parse(readFileSync(confPath, "utf8")) as TauriConf;
  const version = resolveAppVersion(conf, (rel) => JSON.parse(readFileSync(resolve(dirname(confPath), rel), "utf8")) as { version?: unknown });
  if (!conf.productName) throw new Error("tauri.conf.json has no productName");
  const feedUrl = conf.plugins?.updater?.endpoints?.[0];
  return { productName: conf.productName, version, feedUrl };
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function renameInstaller(dir: string) {
  const { productName, version } = project();
  const installers = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith("-setup.exe")) : [];
  const expected = tauriInstallerFileName(productName, version);
  if (installers.length !== 1) fail(`expected one installer in ${dir}, found ${installers.length}: ${installers.join(", ")}`);
  if (installers[0] !== expected) fail(`the installer is ${installers[0]}, expected ${expected} (version ${version})`);
  const target = installerFileName(productName, version);
  renameSync(join(dir, expected), join(dir, target));
  if (existsSync(join(dir, `${expected}.sig`))) renameSync(join(dir, `${expected}.sig`), join(dir, `${target}.sig`));
  process.stdout.write(`${target}\n`);
}

function writeFeed(dir: string, date: string | undefined) {
  const { productName, version, feedUrl } = project();
  if (!date) fail("feed needs --date <ISO time>");
  if (!feedUrl) fail("tauri.conf.json has no plugins.updater.endpoints");
  const file = installerFileName(productName, version);
  if (!existsSync(join(dir, file))) fail(`missing ${file} in ${dir}`);
  const sig = join(dir, `${file}.sig`);
  if (!existsSync(sig)) {
    process.stdout.write("No installer signature (the signing secret is not set): no update feed written.\n");
    return;
  }
  const feed = buildFeed({ version, notes: `Revamp Presenter ${version}`, date, url: releaseAssetUrl(feedUrl, version, file), signature: readFileSync(sig, "utf8").trim() });
  writeFileSync(join(dir, "latest.json"), `${JSON.stringify(feed, null, 2)}\n`);
  process.stdout.write(`${join(dir, "latest.json")}\n`);
}

/** Move a file, also across file systems. */
function move(from: string, to: string) {
  try {
    renameSync(from, to);
  } catch {
    copyFileSync(from, to);
    rmSync(from);
  }
}

function renameMacArchive(from: string, to: string) {
  const { productName, version } = project();
  const archive = join(from, tauriMacArchiveFileName(productName));
  if (!existsSync(archive)) {
    process.stdout.write("No update archive (the signing secret is not set): the disk image is published alone.\n");
    return;
  }
  if (!existsSync(`${archive}.sig`)) fail(`${archive} has no .sig: the update archive must be signed`);
  const target = macArchiveFileName(productName, version);
  mkdirSync(to, { recursive: true });
  move(archive, join(to, target));
  move(`${archive}.sig`, join(to, `${target}.sig`));
  process.stdout.write(`${target}\n`);
}

function mergeMacPlatform(feedPath: string, dir: string, out: string | undefined) {
  const { productName, version, feedUrl } = project();
  if (!out) fail("merge-platform needs --out <file>");
  if (!feedUrl) fail("tauri.conf.json has no plugins.updater.endpoints");
  if (!existsSync(feedPath)) {
    process.stdout.write("The release has no latest.json (the Windows build had no signing key): no update feed to add the Mac update to.\n");
    return;
  }
  const file = macArchiveFileName(productName, version);
  if (!existsSync(join(dir, file)) || !existsSync(join(dir, `${file}.sig`))) {
    process.stdout.write("No signed update archive (the signing secret is not set): latest.json is left as it is.\n");
    return;
  }
  const feed = mergePlatform(readFileSync(feedPath, "utf8"), {
    version,
    target: MAC_UPDATER_TARGET,
    url: releaseAssetUrl(feedUrl, version, file),
    signature: readFileSync(join(dir, `${file}.sig`), "utf8").trim(),
  });
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, `${JSON.stringify(feed, null, 2)}\n`);
  process.stdout.write(`${out}\n`);
}

function main(argv: string[]) {
  const [command, ...rest] = argv;
  try {
    switch (command) {
      case "installer-name": {
        const { productName, version } = project();
        process.stdout.write(`${installerFileName(productName, version)}\n`);
        return;
      }
      case "rename-installer":
        if (!rest[0]) fail("rename-installer <dir>");
        return renameInstaller(rest[0]);
      case "feed": {
        const at = rest.indexOf("--date");
        if (!rest[0] || rest[0] === "--date") fail("feed <dir> --date <ISO time>");
        return writeFeed(rest[0], at >= 0 ? rest[at + 1] : undefined);
      }
      case "check-tag": {
        const { version } = project();
        if (rest[0] !== `v${version}`) fail(`tag ${rest[0] ?? "(none)"} does not match the version v${version} in package.json`);
        process.stdout.write(`v${version}\n`);
        return;
      }
      case "rename-mac-archive":
        if (!rest[0] || !rest[1]) fail("rename-mac-archive <from dir> <to dir>");
        return renameMacArchive(rest[0], rest[1]);
      case "merge-platform": {
        const at = rest.indexOf("--out");
        if (!rest[0] || !rest[1] || at === 0 || at === 1) fail("merge-platform <latest.json> <dir> --out <file>");
        return mergeMacPlatform(rest[0], rest[1], at >= 0 ? rest[at + 1] : undefined);
      }
      default:
        fail(
          "usage: release-cli.ts installer-name | rename-installer <dir> | feed <dir> --date <iso> | check-tag <tag> | rename-mac-archive <from> <to> | merge-platform <latest.json> <dir> --out <file>",
        );
    }
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}

main(process.argv.slice(2));
