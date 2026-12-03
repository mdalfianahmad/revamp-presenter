/**
 * Page URLs (US-011): which links are fetched, and the JSON form of a page (SPIKES.md (a)).
 * The one module that owns the content image host.
 */

/** Slide images are content images hosted here (US-011-AC4). */
export const CONTENT_IMAGE_HOST = "images.squarespace-cdn.com";

/** True only for an http or https URL (US-011-AC6). Same rule as `check_scheme` in Rust. */
export function isFetchableUrl(url: string): boolean {
  const lower = url.slice(0, 8).toLowerCase();
  return lower.startsWith("https://") || lower.startsWith("http://");
}

/** The page's JSON form: the same URL with `format=json` added to its query. */
export function jsonUrl(url: string): string {
  const hash = url.indexOf("#");
  const base = hash === -1 ? url : url.slice(0, hash);
  const fragment = hash === -1 ? "" : url.slice(hash);
  return `${base}${base.includes("?") ? "&" : "?"}format=json${fragment}`;
}

/** An image URL without its query string (and fragment): the key duplicates are removed by. */
export function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

/** True for an absolute http(s) URL on the content image host. */
export function isContentImage(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname === CONTENT_IMAGE_HOST;
  } catch {
    return false;
  }
}
