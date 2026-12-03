/**
 * The `quran` kind on the audience surface (US-033-AC3, US-025): the payload's verses paginated
 * at this surface's size, the current page shown. Every page is built (the others hidden), so
 * what each page holds can be checked on the real bundle. Blocks come from `layout.ts`, the
 * same builder the paginator measured, and set text with `textContent` only.
 *
 * The current page is the payload's `page`, kept on the real pages. Until the host has moved
 * `page` after a zoom or a new Send, the page holding the verse that was showing (or the
 * Send's `startAt`) is shown, so the room never sees a wrong page in between (US-025-AC4).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { VerseRef } from "../config/schema";
import type { QuranPayload } from "../presenting/types";
import { buildPage, metricsFor, type Page } from "./layout";
import { firstVerse, pageOf, PaginationCancelled } from "./paginate";
import { pagesKey, paginatePayload } from "./pages";
import { defaultScheduler } from "./measure";
import { payloadExtras } from "./payload";
import "./quran-page.css";

interface Result {
  key: string;
  seq: number | null;
  pages: Page[];
}

interface Hold {
  /** The payload page this hold applies to; a page step from the host ends it. */
  forPage: number;
  index: number;
}

export function QuranPage({ payload, width, height }: { payload: QuranPayload; width: number; height: number }) {
  const key = pagesKey(payload, { width, height });
  const { names, startAt } = payloadExtras(payload);
  const [result, setResult] = useState<Result | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const shown = useRef<{ seq: number | null; ref: VerseRef | null }>({ seq: null, ref: null });
  const latest = useRef({ payload, startAt });
  useLayoutEffect(() => {
    latest.current = { payload, startAt };
  });
  const screen = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const { payload: p } = latest.current;
    paginatePayload(p, { width, height }, defaultScheduler(() => cancelled))
      .then((pages) => {
        if (cancelled) return;
        const now = latest.current;
        const nowSeq = payloadExtras(now.payload).seq;
        const prev = shown.current;
        let index: number | null = null;
        if (nowSeq !== prev.seq || prev.seq === null) {
          if (now.startAt) index = pageOf(pages, now.startAt);
        } else if (prev.ref) {
          index = pageOf(pages, prev.ref);
        }
        setHold(index !== null && index >= 0 ? { forPage: now.payload.page, index } : null);
        setResult({ key, seq: nowSeq, pages });
      })
      .catch((e: unknown) => {
        if (!(e instanceof PaginationCancelled)) throw e;
      });
    return () => {
      cancelled = true;
    };
    // The key holds everything the pages depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const pages = result?.pages ?? null;
  const last = pages ? pages.length - 1 : 0;
  const current = pages ? (hold && hold.forPage === payload.page ? hold.index : Math.min(Math.max(payload.page, 0), last)) : -1;

  useEffect(() => {
    if (pages && current >= 0) shown.current = { seq: result?.seq ?? null, ref: firstVerse(pages, current) };
  }, [pages, current, result]);

  // Build every page when the pages change; only the current one is visible.
  useLayoutEffect(() => {
    const el = screen.current;
    if (!el) return;
    if (!pages) {
      el.replaceChildren();
      return;
    }
    const m = metricsFor({ width, height });
    el.replaceChildren(...pages.map((p, i) => buildPage(document, p, i, names, m)));
    // Names only change with the content, which changes the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages]);

  useLayoutEffect(() => {
    const el = screen.current;
    if (!el) return;
    for (const page of Array.from(el.children) as HTMLElement[]) {
      const on = page.getAttribute("data-quran-page") === String(current);
      page.toggleAttribute("data-current", on);
      page.style.visibility = on ? "visible" : "hidden";
    }
  }, [current, pages]);

  return (
    <div
      className="quran-screen"
      data-quran-screen
      data-quran-state={pages && result?.key === key ? "ready" : "measuring"}
      data-page-count={pages ? pages.length : undefined}
      data-current-page={pages ? current : undefined}
      ref={screen}
    />
  );
}
