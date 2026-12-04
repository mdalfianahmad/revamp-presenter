/**
 * A resource page shown as enlarged text (US-013). The content is the sanitiser's output
 * (`src/pages/sanitize.ts`), set in the host text column (US-049-AC3). It opens at
 * `text.defaultZoom`; A− and A+ step by the limits in `src/presenting/limits.ts`. Arabic runs
 * carry `dir="rtl" lang="ar"` from the sanitiser and are set in the Arabic font by CSS.
 * "Send to screen" sends the sanitised content, the current zoom and scroll 0 (AC4); Send takes a
 * copy, so a later zoom here does not reach the audience (AC5).
 */
import { useMemo, useState } from "react";
import { useConfigState } from "../config/react";
import type { ExtractedPage } from "../pages/extract";
import { sanitizePageHtml } from "../pages/sanitize";
import { HostTextColumn } from "../presenting/HostTextColumn";
import { SendToScreen } from "../presenting/SendToScreen";
import { SCROLL_FRACTION, TEXT_ZOOM } from "../presenting/limits";
import { fillMessage } from "../slides/strings";
import { HOST_TEXT_BASE_PX, TEXT_STRINGS as S } from "./strings";
import { PAGE_TEXT_CLASS } from "./page-text";
import "./text.css";

const clampZoom = (z: number) => Math.min(TEXT_ZOOM.max, Math.max(TEXT_ZOOM.min, z));

export function TextView({ title, page }: { title: string; page: ExtractedPage }) {
  const { config } = useConfigState();
  const [zoom, setZoom] = useState(() => clampZoom(config.text.defaultZoom));
  const html = useMemo(() => sanitizePageHtml(page.html, page.images), [page]);
  return (
    <div className="text-view" data-text-view>
      <div className="text-view__bar">
        <span className="text-view__note">{S.note}</span>
        <span className="text-view__spacer" />
        <button type="button" className="text-view__zoom" aria-label={S.smaller} disabled={zoom <= TEXT_ZOOM.min} onClick={() => setZoom((z) => clampZoom(z - TEXT_ZOOM.step))}>
          {S.smallerMark}
        </button>
        <span className="text-view__zoom-label" data-text-zoom>
          {fillMessage(S.zoom, { zoom })}
        </span>
        <button type="button" className="text-view__zoom" aria-label={S.larger} disabled={zoom >= TEXT_ZOOM.max} onClick={() => setZoom((z) => clampZoom(z + TEXT_ZOOM.step))}>
          {S.largerMark}
        </button>
        <SendToScreen content={() => ({ kind: "text", title, payload: { html, zoom, scroll: SCROLL_FRACTION.min } })} />
      </div>
      <article className="text-view__article">
        <HostTextColumn>
          {/* Sanitised by the one sanitiser above (US-014); never raw fetched HTML. */}
          <div className={`text-view__body ${PAGE_TEXT_CLASS}`} data-text-body style={{ fontSize: `${(HOST_TEXT_BASE_PX * zoom) / 100}px` }} dangerouslySetInnerHTML={{ __html: html }} />
        </HostTextColumn>
      </article>
    </div>
  );
}
