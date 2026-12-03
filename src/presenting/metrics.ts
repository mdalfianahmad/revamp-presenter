/**
 * Live text measurement for scrolling (US-029-AC4, US-030-AC1): a step is a share of the
 * audience viewport height, and the live scroll position is a fraction of the scroll range, so
 * a step needs the viewport and content heights. The host preview lays the live text out
 * exactly as the audience does (same renderer, reference 16:9 size) and registers a measurer.
 */
export interface TextMetrics {
  /** Audience viewport height. */
  viewport: number;
  /** Height of the whole text column, in the same units. */
  content: number;
}

type Measure = () => TextMetrics | null;
let measurers: Measure[] = [];

/** Register a measurer; the last one registered is used. `null` clears all (tests). */
export function setTextMeasure(fn: Measure | null): () => void {
  if (fn === null) {
    measurers = [];
    return () => undefined;
  }
  measurers.push(fn);
  return () => {
    measurers = measurers.filter((m) => m !== fn);
  };
}

export function measureLiveText(): TextMetrics | null {
  const m = measurers[measurers.length - 1];
  return m ? m() : null;
}
