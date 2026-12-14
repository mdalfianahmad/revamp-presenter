/**
 * Release naming (US-044): the one version source, the installer file name and the asset links
 * the update feed points at. Pure; used by the release script (`release-cli.ts`) that the
 * Windows and macOS workflows run, and by tests. Session 31 added the macOS update archive and the
 * merge of its feed entry (US-046-AC7, amended 14 December 2026).
 */
import { parseVersion } from "./version.ts";

/** Tauri's `version` may be a literal or a path to a package.json, relative to tauri.conf.json. */
export function resolveAppVersion(conf: { version?: unknown }, readJson: (relativePath: string) => { version?: unknown }): string {
  const value = conf.version;
  if (typeof value !== "string" || value === "") throw new Error("tauri.conf.json has no version");
  const version = value.endsWith(".json") ? readJson(value).version : value;
  if (!parseVersion(version)) throw new Error(`the app version must be MAJOR.MINOR.PATCH (numbers only), got ${JSON.stringify(version)}`);
  return version as string;
}

/** The file name Tauri's NSIS bundler gives the installer. */
export function tauriInstallerFileName(productName: string, version: string): string {
  return `${productName}_${version}_x64-setup.exe`;
}

/** The published installer name: Tauri's, with no spaces (PRD 8.6, US-044-AC1). */
export function installerFileName(productName: string, version: string): string {
  return tauriInstallerFileName(productName.trim().split(/\s+/).join("-"), version);
}

const LATEST_FEED = "/releases/latest/download/latest.json";

/** The download link of a release asset, from the configured feed URL (a GitHub "latest" link). */
export function releaseAssetUrl(feedUrl: string, version: string, file: string): string {
  const url = new URL(feedUrl);
  if (url.protocol !== "https:" || url.hostname !== "github.com" || !url.pathname.endsWith(LATEST_FEED) || url.search || url.hash) {
    throw new Error(`the update feed must be a GitHub ${LATEST_FEED} link, got ${feedUrl}`);
  }
  if (!parseVersion(version)) throw new Error(`bad version ${version}`);
  const repo = url.pathname.slice(0, -LATEST_FEED.length);
  return `${url.origin}${repo}/releases/download/v${version}/${encodeURIComponent(file)}`;
}

/** The update feed the updater reads (`latest.json`, Tauri's static JSON format). */
export interface UpdateFeed {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, { signature: string; url: string }>;
}

export function buildFeed(args: { version: string; notes: string; date: string; url: string; signature: string }): UpdateFeed {
  if (!parseVersion(args.version)) throw new Error(`bad version ${args.version}`);
  if (Number.isNaN(Date.parse(args.date))) throw new Error(`bad date ${args.date}`);
  if (!args.signature) throw new Error("the feed needs the installer signature");
  return {
    version: args.version,
    notes: args.notes,
    pub_date: new Date(args.date).toISOString(),
    platforms: { "windows-x86_64": { signature: args.signature, url: args.url } },
  };
}

/** Session 31: the updater key of the Mac build (the macOS workflow builds on Apple Silicon). */
export const MAC_UPDATER_TARGET = "darwin-aarch64";

/** The update archive Tauri writes for a macOS app bundle (`createUpdaterArtifacts`). */
export function tauriMacArchiveFileName(productName: string): string {
  return `${productName}.app.tar.gz`;
}

/** The published update archive name: with the version and the architecture, no spaces. */
export function macArchiveFileName(productName: string, version: string): string {
  if (!parseVersion(version)) throw new Error(`bad version ${version}`);
  return `${productName.trim().split(/\s+/).join("-")}_${version}_aarch64.app.tar.gz`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The feed `feedText` with `target`'s entry set to `url` and `signature`. Every other field and
 * every other platform's entry is kept as it is (the Windows entry the Windows release wrote).
 * Refuses a feed that is not a well-formed update feed or that names another version than the
 * build's, so a Mac archive is never paired with a different release.
 */
export function mergePlatform(feedText: string, entry: { version: string; target: string; url: string; signature: string }): UpdateFeed {
  let feed: unknown;
  try {
    feed = JSON.parse(feedText);
  } catch {
    throw new Error("latest.json is not JSON");
  }
  if (!isObject(feed) || !parseVersion(feed.version) || !isObject(feed.platforms)) throw new Error("latest.json is not an update feed");
  for (const [name, p] of Object.entries(feed.platforms)) {
    if (!isObject(p) || typeof p.url !== "string" || typeof p.signature !== "string") throw new Error(`latest.json has a broken entry ${name}`);
  }
  if (feed.version !== entry.version) throw new Error(`latest.json is for version ${String(feed.version)}, this build is ${entry.version}`);
  if (!entry.target) throw new Error("no platform key");
  if (!entry.signature) throw new Error("the feed needs the update archive's signature");
  return { ...(feed as unknown as UpdateFeed), platforms: { ...(feed.platforms as UpdateFeed["platforms"]), [entry.target]: { signature: entry.signature, url: entry.url } } };
}
