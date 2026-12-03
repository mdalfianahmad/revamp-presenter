/**
 * Slide images from the offline cache (US-043-AC5). A cached image is shown from a blob URL made
 * from its stored bytes; an image that is not cached keeps its own address. One blob per image
 * for the life of the window: the thumbnails and the stage share it.
 */
import { withoutQuery } from "../pages/url";
import type { HostBridge } from "../platform/bridge";

type Source = Pick<HostBridge, "cacheImageGet">;

const blobs = new WeakMap<Source, Map<string, string>>();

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
      found[url] = blob;
    }),
  );
  return found;
}

/** Forget the blob made for `url`: its cached bytes were replaced. */
export function forgetImage(bridge: Source, url: string): void {
  const memo = memoFor(bridge);
  const key = withoutQuery(url);
  const blob = memo.get(key);
  if (blob) {
    URL.revokeObjectURL(blob);
    memo.delete(key);
  }
}
