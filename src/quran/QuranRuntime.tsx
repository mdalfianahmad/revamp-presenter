/**
 * Keeps the live Quran page right (US-025-AC3, AC4; US-026-AC3). The presenting reducer only
 * moves `page` by one and changes `scale`; it cannot measure. This host-side runtime paginates
 * the live payload at the audience window's size (the same function the audience page uses)
 * and moves `page` with ordinary page steps:
 * - after a new Send with `startAt`, to the page holding that verse;
 * - after a zoom, to the page holding the first verse of the page shown before it;
 * - after a step past the real last page (`pageCount` is an upper bound), back to the last page.
 * It also records the live page's first verse for "Set bookmark" (US-026-AC1). Renders nothing.
 */
import { useEffect, useRef } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import type { VerseRef } from "../config/schema";
import { AUDIENCE_REFERENCE } from "../presenting/limits";
import { usePresenting } from "../presenting/PresentingProvider";
import type { QuranPayload } from "../presenting/types";
import type { Page, Size } from "./layout";
import { setLiveFirstVerse } from "./live";
import { firstVerse, pageOf } from "./paginate";
import { pagesKey, paginatePayload } from "./pages";
import { payloadExtras } from "./payload";

interface Placed {
  seq: number | null;
  scale: number;
  pages: Page[];
  page: number;
}

/** Paginations kept per key; a zoom back reuses the earlier one. */
const CACHE_LIMIT = 8;

export function QuranRuntime() {
  const bridge = useHostBridge();
  const { state, page } = usePresenting();
  const live = state.live?.kind === "quran" ? state.live.payload : null;
  const latest = useRef<QuranPayload | null>(live);
  const placed = useRef<Placed | null>(null);
  const cache = useRef(new Map<string, Page[]>());
  const chain = useRef<Promise<void>>(Promise.resolve());
  const stepRef = useRef(page);
  // Runs before the effect below, so a queued run always reads the newest payload.
  useEffect(() => {
    latest.current = live;
    stepRef.current = page;
  });

  useEffect(() => {
    if (!live) {
      placed.current = null;
      setLiveFirstVerse(null);
      return;
    }
    let disposed = false;
    chain.current = chain.current.then(async () => {
      const payload = latest.current;
      if (disposed || !payload) return;
      const size: Size = (await bridge.audienceViewport().catch(() => null)) ?? AUDIENCE_REFERENCE;
      const key = pagesKey(payload, size);
      let pages = cache.current.get(key);
      if (!pages) {
        pages = await paginatePayload(payload, size);
        cache.current.set(key, pages);
        if (cache.current.size > CACHE_LIMIT) cache.current.delete(cache.current.keys().next().value as string);
      }
      // Only the newest state is acted on; an older run's result stays cached for it.
      if (disposed || latest.current !== payload) return;
      const { seq, startAt } = payloadExtras(payload);
      const before = placed.current;
      const last = pages.length - 1;
      let target = Math.min(Math.max(payload.page, 0), last);
      let anchor: VerseRef | null = null;
      if (!before || before.seq !== seq) {
        anchor = startAt;
      } else if (before.scale !== payload.scale) {
        anchor = firstVerse(before.pages, before.page);
      }
      if (anchor) {
        const at = pageOf(pages, anchor);
        if (at >= 0) target = at;
      }
      placed.current = { seq, scale: payload.scale, pages, page: target };
      setLiveFirstVerse(firstVerse(pages, target));
      const delta = target - payload.page;
      for (let i = 0; i < Math.abs(delta); i++) stepRef.current(delta > 0 ? 1 : -1);
    });
    return () => {
      disposed = true;
    };
  }, [live, bridge]);

  useEffect(() => () => setLiveFirstVerse(null), []);
  return null;
}
