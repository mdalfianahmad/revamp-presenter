/**
 * The update feed (`latest.json`, Tauri's static format): `{version, notes, pub_date, platforms}`
 * where each platform has a `url` and a `signature`. A file that does not have that shape, or whose
 * version is not MAJOR.MINOR.PATCH, is malformed and never offers an update (US-045-AC3).
 */
import { isNewer, isVersion } from "./version";

export type FeedVerdict = { kind: "available"; version: string } | { kind: "latest" } | { kind: "malformed" };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The feed's version when the text is a well-formed feed, else null. */
export function feedVersion(text: string): string | null {
  let feed: unknown;
  try {
    feed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(feed) || !isVersion(feed.version) || !isObject(feed.platforms)) return null;
  for (const entry of Object.values(feed.platforms)) {
    if (!isObject(entry) || typeof entry.url !== "string" || typeof entry.signature !== "string") return null;
  }
  return feed.version;
}

/** What the feed means for an app running `running`. */
export function judgeFeed(text: string, running: string): FeedVerdict {
  const version = feedVersion(text);
  if (version === null) return { kind: "malformed" };
  return isNewer(version, running) ? { kind: "available", version } : { kind: "latest" };
}
