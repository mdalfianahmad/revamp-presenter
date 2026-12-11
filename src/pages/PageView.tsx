/**
 * The route `view:page`: a resource page as slides or as enlarged text (US-011..US-015). The
 * page is fetched through the bridge, extracted, and shown in the view the page's `render`
 * chooses. A failure shows its sentence and code and never touches presenting state (US-015).
 *
 * Cache first (US-043): a saved copy is shown at once and a fresh one is fetched in the
 * background. A fresh copy that differs replaces the saved copy and the host view (AC2), never
 * the live content; a failed fetch keeps the saved copy and says when it was saved (AC3). A page
 * with no saved copy is fetched, shown and saved (AC4). Slide images in the cache are shown from
 * it (AC5).
 */
import { useEffect, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState } from "../config/react";
import type { PageNode } from "../config/schema";
import { detailFromError } from "../log/errors";
import { useLogger } from "../log/react";
import type { ErrorCode } from "../log/errors";
import { fillMessage } from "../slides/strings";
import { viewAttrs } from "../nav/attrs";
import type { FoundKind } from "../nav/tags";
import { findNode } from "../nav/model";
import { useNav } from "../nav/NavProvider";
import { SendUnavailable } from "../slides/SendUnavailable";
import { TextView } from "../text/TextView";
import { chooseView } from "./decide";
import type { ExtractedPage } from "./extract";
import { formatStamp } from "../offline/format";
import { cachedImageSources } from "../offline/images";
import { samePage } from "../offline/record";
import { fetchFresh } from "./load";
import { sectionsFor } from "../slides/sections";
import { SlidesPage } from "./SlidesPage";
import { pageStoreFor } from "./store";
import { PAGE_STRINGS as S } from "./strings";
import "./pages.css";

type Shown =
  | { status: "loading" }
  | {
      status: "ok";
      page: ExtractedPage;
      /** Slide image addresses that come from the offline cache, by the address the page lists. */
      sources: Record<string, string>;
      /** The stored date of the saved copy being shown because a fresh one could not be fetched. */
      savedAt: string | null;
    }
  | { status: "error"; code: ErrorCode; message: string; url: string };

function Failure({ shown, retry }: { shown: Extract<Shown, { status: "error" }>; retry: () => void }) {
  return (
    <div className="page-view__failure">
      <p role="alert" className="page-view__error" data-page-error>
        {shown.message}
      </p>
      {shown.code === "PAGE-404" && (
        <p className="page-view__url" data-page-error-url>
          {shown.url}
        </p>
      )}
      {shown.code === "PAGE-FETCH-TIMEOUT" && (
        <button type="button" className="page-view__retry" onClick={retry}>
          {S.retry}
        </button>
      )}
      <SendUnavailable />
    </div>
  );
}

export function PageView() {
  const nav = useNav();
  const bridge = useHostBridge();
  const logger = useLogger();
  const { config } = useConfigState();
  const found = nav.current.nodeId ? findNode(config.resources, nav.current.nodeId) : undefined;
  const node = found && found.type === "page" ? (found as PageNode) : undefined;
  const url = node?.url ?? "";
  const [attempt, setAttempt] = useState(0);
  // The result of the load for `key`; anything older reads as loading (no reset inside the effect).
  const key = `${attempt}:${url}`;
  const [result, setResult] = useState<{ key: string; shown: Shown } | null>(null);
  const shown: Shown = result?.key === key ? result.shown : { status: "loading" };

  useEffect(() => {
    let live = true;
    const store = pageStoreFor(bridge);
    const show = async (page: ExtractedPage, savedAt: string | null) => {
      const sources = await cachedImageSources(bridge, page.images);
      if (live) setResult({ key, shown: { status: "ok", page, sources, savedAt } });
    };
    const remember = (fresh: { page: ExtractedPage; found: FoundKind }) =>
      store.put(url, fresh.page, fresh.found).catch((e: unknown) => void logger.report("CACHE-WRITE", { ...detailFromError(e), url, node: node?.id }));
    void (async () => {
      const saved = await store.getEntry(url);
      if (saved) {
        if (!live) return;
        await show(saved.page, null);
        const latest = await fetchFresh(bridge, url);
        if (latest.status === "ok") {
          if (samePage(saved.page, latest.page)) return;
          await remember(latest);
          await show(latest.page, null);
        } else if (live) {
          logger.report(latest.code, { ...latest.detail, node: node?.id });
          await show(saved.page, saved.fetchedAt);
        }
        return;
      }
      const fresh = await fetchFresh(bridge, url);
      // A page fetched is kept even when the person has already moved on (the itinerary tag reads it).
      if (fresh.status === "ok") await remember(fresh);
      if (!live) return;
      if (fresh.status === "ok") await show(fresh.page, null);
      else setResult({ key, shown: { status: "error", code: fresh.code, message: logger.report(fresh.code, { ...fresh.detail, node: node?.id }), url } });
    })();
    return () => {
      live = false;
    };
    // A new node, a changed link or Retry loads again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, key]);

  const kind = shown.status === "ok" ? chooseView(node?.render, shown.page) : null;
  const title = node?.label ?? "";
  return (
    <section className="page-view" {...viewAttrs(nav.current)} {...(url ? { "data-node-url": url } : {})} data-page-state={kind ?? shown.status}>
      <div className="page-view__head">
        <h1 className="page-view__title">{title}</h1>
        {url && (
          <span className="page-view__source">
            {S.source} {url}
          </span>
        )}
      </div>
      {shown.status === "ok" && shown.savedAt !== null && (
        <p className="page-view__saved" data-saved-copy>
          {fillMessage(S.savedCopy, { date: formatStamp(shown.savedAt) })}
        </p>
      )}
      {shown.status === "loading" && <p className="page-view__loading">{S.loading}</p>}
      {shown.status === "error" && <Failure shown={shown} retry={() => setAttempt((n) => n + 1)} />}
      {shown.status === "ok" && kind === "slides" && <SlidesPage title={title} page={shown.page} sources={shown.sources} sections={sectionsFor(config.slides?.sections, url, shown.page.images.length)} />}
      {shown.status === "ok" && kind === "text" && <TextView title={title} page={shown.page} />}
    </section>
  );
}
