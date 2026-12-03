/**
 * Loading a resource page (US-011, US-015): fetch through the bridge (never `fetch()` in the
 * page, US-011-AC1), the JSON form first, then the HTML page when the JSON form has no main
 * content (SPIKES.md (a)); extract; keep it in the PageStore. A failure comes back as an error
 * code and the log detail; the view shows it.
 */
import { detailFromError, isErrorCode, type ErrorCode, type ErrorDetail } from "../log/errors";
import type { HostBridge, PageResponse } from "../platform/bridge";
import { chooseView } from "./decide";
import { extractHtml, extractJson, isEmptyPage, type ExtractedPage } from "./extract";
import type { PageStore } from "./store";
import { isFetchableUrl, jsonUrl } from "./url";

export type PageLoad =
  | { status: "ok"; page: ExtractedPage; fromCache: boolean }
  | { status: "error"; code: ErrorCode; detail: ErrorDetail };

/** Codes the native fetch reports at the start of its error (`src-tauri/src/fetch.rs`). */
const FETCH_CODES: ErrorCode[] = ["PAGE-URL-SCHEME", "PAGE-FETCH-TIMEOUT", "PAGE-OFFLINE"];

type Fetched = { ok: true; response: PageResponse } | { ok: false; code: ErrorCode; detail: ErrorDetail };

async function get(bridge: Pick<HostBridge, "fetchPage">, url: string): Promise<Fetched> {
  try {
    return { ok: true, response: await bridge.fetchPage(url) };
  } catch (e) {
    const detail = detailFromError(e);
    const code = detail.cause && isErrorCode(detail.cause) && FETCH_CODES.includes(detail.cause) ? detail.cause : "PAGE-OFFLINE";
    return { ok: false, code, detail: { ...detail, url } };
  }
}

const isSuccess = (status: number) => status >= 200 && status < 300;

function statusError(url: string, status: number): PageLoad {
  return { status: "error", code: status === 404 ? "PAGE-404" : "PAGE-HTTP", detail: { url, status } };
}

export async function loadPage(bridge: Pick<HostBridge, "fetchPage">, store: PageStore, url: string): Promise<PageLoad> {
  if (!isFetchableUrl(url)) return { status: "error", code: "PAGE-URL-SCHEME", detail: { url } };

  let page: ExtractedPage | null = null;
  const json = await get(bridge, jsonUrl(url));
  if (!json.ok) {
    if (json.code === "PAGE-OFFLINE") {
      const kept = await store.get(url);
      if (kept) return { status: "ok", page: kept, fromCache: true };
    }
    return { status: "error", code: json.code, detail: { ...json.detail, url } };
  }
  if (json.response.status === 404) return statusError(url, 404);
  if (isSuccess(json.response.status)) page = extractJson(json.response.body);

  if (!page) {
    // The JSON form failed or had no main content: the HTML page itself.
    const html = await get(bridge, url);
    if (!html.ok) return { status: "error", code: html.code, detail: html.detail };
    if (!isSuccess(html.response.status)) return statusError(url, html.response.status);
    page = extractHtml(html.response.body);
  }

  if (isEmptyPage(page)) return { status: "error", code: "PAGE-EMPTY", detail: { url } };
  await store.put(url, page, chooseView("auto", page));
  return { status: "ok", page, fromCache: false };
}
