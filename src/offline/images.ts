/**
 * Slide images from the offline cache (US-043-AC5). A cached image is shown from a blob URL made
 * from its stored bytes; an image that is not cached keeps its own address. One blob per image
 * for the life of the window: the thumbnails and the stage share it.
 *
 * Session 11: a blob URL belongs to the host window, so the audience window cannot open it. What
 * "Send to screen" sends therefore carries each cached image as a `data:` URL made from the same
 * bytes (`audienceSources`), and the audience page draws what it is given.
 */
import { withoutQuery } from "../pages/url";
import type { HostBridge } from "../platform/bridge";

type Source = Pick<HostBridge, "cacheImageGet">;

const blobs = new WeakMap<Source, Map<string, string>>();

/** The stored image behind each blob URL this module made, and its data URL once asked for. */
const stored = new Map<string, { contentType: string; bytes: Uint8Array; data?: string | null }>();

function memoFor(bridge: Source): Map<string, string> {
  let memo = blobs.get(bridge);
  if (!memo) {
    memo = new Map();
    blobs.set(bridge, memo);
  }
  return memo;
}

/** The blob URL for each of `urls` that is in the cache, by the URL asked for. Others are absent. */
export async function cachedImageSources(bridge: Source, urls: readonly string[]): Promise<Record<string, string>> {
  const memo = memoFor(bridge);
  const found: Record<string, string> = {};
  await Promise.all(
    urls.map(async (url) => {
      const key = withoutQuery(url);
      const known = memo.get(key);
      if (known) {
        found[url] = known;
        return;
      }
      let image;
      try {
        image = await bridge.cacheImageGet(url);
      } catch {
        return;
      }
      if (!image) return;
      const blob = URL.createObjectURL(new Blob([image.bytes as BlobPart], { type: image.contentType }));
      memo.set(key, blob);
      stored.set(blob, { contentType: image.contentType, bytes: image.bytes });
      found[url] = blob;
    }),
  );
  return found;
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * `bytes` as a `data:<image type>;base64,` URL, or null when `contentType` is not an image type.
 * Only the media type is kept (lower case, parameters dropped). Plain code, no browser API.
 */
export function bytesToDataUrl(contentType: string, bytes: Uint8Array): string | null {
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (!/^image\/[a-z0-9.+-]+$/.test(type)) return null;
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out.push(
      BASE64[(n >> 18) & 63],
      BASE64[(n >> 12) & 63],
      i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : "=",
      i + 2 < bytes.length ? BASE64[n & 63] : "=",
    );
  }
  return `data:${type};base64,${out.join("")}`;
}

/**
 * What the audience window should draw for each of `images`, given the host's `sources` (from
 * `cachedImageSources`): the cached copy as a data URL, else the image's own address. Undefined
 * when no image is cached, so an uncached Send is exactly what it was before.
 */
export function audienceSources(images: readonly string[], sources: Readonly<Record<string, string>>): string[] | undefined {
  let any = false;
  const out = images.map((url) => {
    const entry = stored.get(sources[url]);
    if (!entry) return url;
    if (entry.data === undefined) entry.data = bytesToDataUrl(entry.contentType, entry.bytes);
    if (entry.data === null) return url;
    any = true;
    return entry.data;
  });
  return any ? out : undefined;
}

/** Forget the blob made for `url`: its cached bytes were replaced. */
export function forgetImage(bridge: Source, url: string): void {
  const memo = memoFor(bridge);
  const key = withoutQuery(url);
  const blob = memo.get(key);
  if (blob) {
    stored.delete(blob);
    URL.revokeObjectURL(blob);
    memo.delete(key);
  }
}
