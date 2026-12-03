/**
 * "Prepare for offline" (US-042): fetch every `page` node's URL and every slide image those pages
 * list, and keep them in the offline cache.
 *
 * - Items run one after the other: a page, then its images (AC1). The total grows by a page's
 *   images once that page has been fetched; progress is "n of total" for the item in progress (AC2).
 * - Stop is checked before each item, so the item in progress always finishes (AC2). A write that
 *   fails or is stopped leaves the previous copy (the bridge writes through a temporary file and a
 *   rename, AC3), and a fetch that fails writes nothing (AC3, AC8).
 * - A link edited while the run is under way is not saved: before each item and after a page has
 *   been fetched, the node's link is read again, and the item is "not saved" when it changed (AC6).
 * - The result is a summary of saved, failed and not-saved items (AC4).
 *
 * The page is fetched with `fetchFresh`, the same call the page view makes, and never from the
 * cache, so offline is a failure (AC8).
 */
import type { ErrorCode, ErrorDetail } from "../log/errors";
import { detailFromError, isErrorCode } from "../log/errors";
import type { Logger } from "../log/report";
import { fetchFresh } from "../pages/load";
import type { PageStore } from "../pages/store";
import { withoutQuery } from "../pages/url";
import type { HostBridge } from "../platform/bridge";
import { fillMessage } from "../slides/strings";
import { forgetImage } from "./images";
import { OFFLINE_STRINGS as S } from "./strings";

/** A `page` node to prepare: its id, its name and its link when the run started. */
export interface PrepareTarget {
  id: string;
  label: string;
  url: string;
}

export interface PrepareItem {
  kind: "page" | "image";
  /** What the item is called in progress and in the summary. */
  name: string;
  url: string;
  status: "saved" | "failed" | "not-saved";
  /** The error code of a failed item. */
  code?: ErrorCode;
}

/** The item in progress: its 1-based place and the number of items known so far. */
export interface PrepareProgress {
  n: number;
  total: number;
  name: string;
}

export interface PrepareSummary {
  saved: PrepareItem[];
  failed: PrepareItem[];
  /** Items whose link was edited during the run (US-042-AC6). */
  notSaved: PrepareItem[];
  /** True when the run was stopped before the end. */
  cancelled: boolean;
}

export interface PrepareEnv {
  bridge: Pick<HostBridge, "fetchPage" | "cacheImageFetch" | "cacheImageGet" | "cacheStats" | "cacheStatePut">;
  store: PageStore;
  logger: Logger;
  targets: PrepareTarget[];
  /** The node's link now, or undefined when the node is gone. */
  currentUrl(id: string): string | undefined;
  /** True once the person pressed Cancel. */
  stopRequested(): boolean;
  onProgress(progress: PrepareProgress): void;
}

/**
 * The code a failed bridge call reports: the prefix of its message when it is in the catalogue;
 * any other `CACHE-` failure is `CACHE-WRITE`; anything else is `fallback`.
 */
function codeOf(e: unknown, fallback: ErrorCode): { code: ErrorCode; detail: ErrorDetail } {
  const detail = detailFromError(e);
  if (detail.cause && isErrorCode(detail.cause)) return { code: detail.cause, detail };
  return { code: detail.cause?.startsWith("CACHE-") ? "CACHE-WRITE" : fallback, detail };
}

export async function runPrepare(env: PrepareEnv): Promise<PrepareSummary> {
  const summary: PrepareSummary = { saved: [], failed: [], notSaved: [], cancelled: false };
  let total = env.targets.length;
  let n = 0;
  const seenImages = new Set<string>();

  const record = (item: PrepareItem, detail?: ErrorDetail) => {
    if (item.status === "saved") summary.saved.push(item);
    else if (item.status === "not-saved") summary.notSaved.push(item);
    else {
      summary.failed.push(item);
      env.logger.report(item.code!, { ...detail, url: item.url });
    }
  };
  const begin = (name: string) => env.onProgress({ n: ++n, total, name });
  const stopping = () => {
    if (env.stopRequested()) summary.cancelled = true;
    return summary.cancelled;
  };

  for (const target of env.targets) {
    if (stopping()) break;
    begin(fillMessage(S.pageItem, { label: target.label }));
    const page: PrepareItem = { kind: "page", name: target.label, url: target.url, status: "saved" };
    if (env.currentUrl(target.id) !== target.url) {
      record({ ...page, status: "not-saved" });
      continue;
    }
    const fresh = await fetchFresh(env.bridge, target.url);
    if (fresh.status === "error") {
      record({ ...page, status: "failed", code: fresh.code }, fresh.detail);
      continue;
    }
    if (env.currentUrl(target.id) !== target.url) {
      record({ ...page, status: "not-saved" });
      continue;
    }
    try {
      await env.store.put(target.url, fresh.page, fresh.found);
    } catch (e) {
      const { code, detail } = codeOf(e, "CACHE-WRITE");
      record({ ...page, status: "failed", code }, detail);
      continue;
    }
    record(page);

    const images = fresh.page.images.filter((url) => {
      const key = withoutQuery(url);
      if (seenImages.has(key)) return false;
      seenImages.add(key);
      return true;
    });
    total += images.length;
    for (const [i, url] of images.entries()) {
      if (stopping()) break;
      const name = fillMessage(S.imageItem, { label: target.label, n: i + 1 });
      begin(name);
      const image: PrepareItem = { kind: "image", name, url, status: "saved" };
      if (env.currentUrl(target.id) !== target.url) {
        record({ ...image, status: "not-saved" });
        continue;
      }
      try {
        await env.bridge.cacheImageFetch(url);
        forgetImage(env.bridge, url);
        record(image);
      } catch (e) {
        const { code, detail } = codeOf(e, "PAGE-OFFLINE");
        record({ ...image, status: "failed", code }, detail);
      }
    }
  }

  if (!summary.cancelled && summary.saved.length > 0) await recordPrepared(env);
  return summary;
}

/** Keep what the cache holds now, for "Last prepared" (US-042-AC5). A record that cannot be written is only logged. */
async function recordPrepared(env: PrepareEnv): Promise<void> {
  try {
    const stats = await env.bridge.cacheStats();
    await env.bridge.cacheStatePut(JSON.stringify({ pages: stats.pages, images: stats.images, bytes: stats.bytes }));
  } catch (e) {
    env.logger.report("CACHE-WRITE", detailFromError(e));
  }
}
