/**
 * The route `view:page`: a resource page as slides or as enlarged text (US-011..US-015). The
 * page is fetched through the bridge, extracted, and shown in the view the page's `render`
 * chooses. A failure shows its sentence and code and never touches presenting state (US-015).
 */
import { useEffect, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState } from "../config/react";
import type { PageNode } from "../config/schema";
import { useLogger } from "../log/react";
import type { ErrorCode } from "../log/errors";
import { viewAttrs } from "../nav/attrs";
import { findNode } from "../nav/model";
import { useNav } from "../nav/NavProvider";
import { SendUnavailable } from "../slides/SendUnavailable";
import { TextView } from "../text/TextView";
import { chooseView } from "./decide";
import type { ExtractedPage } from "./extract";
import { loadPage } from "./load";
import { SlidesPage } from "./SlidesPage";
import { pageStoreFor } from "./store";
import { PAGE_STRINGS as S } from "./strings";
import "./pages.css";

type Shown =
  | { status: "loading" }
  | { status: "ok"; page: ExtractedPage }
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
    loadPage(bridge, pageStoreFor(bridge), url).then((loaded) => {
      if (!live) return;
      if (loaded.status === "ok") setResult({ key, shown: { status: "ok", page: loaded.page } });
      else setResult({ key, shown: { status: "error", code: loaded.code, message: logger.report(loaded.code, { ...loaded.detail, node: node?.id }), url } });
    });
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
      {shown.status === "loading" && <p className="page-view__loading">{S.loading}</p>}
      {shown.status === "error" && <Failure shown={shown} retry={() => setAttempt((n) => n + 1)} />}
      {shown.status === "ok" && kind === "slides" && <SlidesPage title={title} page={shown.page} />}
      {shown.status === "ok" && kind === "text" && <TextView title={title} page={shown.page} />}
    </section>
  );
}
