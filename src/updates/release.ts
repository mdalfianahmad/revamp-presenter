/**
 * Release naming (US-044): the one version source, the installer file name and the asset links
 * the update feed points at. Pure; used by the release script (`release-cli.ts`) that the
 * Windows workflow runs, and by tests.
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
