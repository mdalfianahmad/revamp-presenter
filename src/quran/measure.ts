/**
 * The real measurer (US-025): blocks built by `layout.ts` are laid out in a hidden column at the
 * audience size, after the fonts they use have loaded, and their heights read in one pass.
 * Tests replace the factory with `setMeasurerFactory` (jsdom has no layout).
 */
import { bodyHeight, buildItem, metricsFor, type PageItem, type Size } from "./layout";
import type { Measurer, MeasurerFactory, Scheduler } from "./paginate";

/** Font tokens (src/styles/tokens.css) the Quran blocks are set in. */
const FONT_TOKENS = ["--font-arabic", "--font-ui"] as const;
/** Size the font faces are asked for at (any size loads the face). */
const FONT_PROBE_PX = 40;
/** Longest slice of work between turns of the event loop (US-025-AC7 allows 200 ms). */
export const PAGINATE_SLICE_MS = 40;

async function loadFonts(sample: string): Promise<void> {
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (!fonts || typeof fonts.load !== "function") return;
  const style = getComputedStyle(document.documentElement);
  const families = FONT_TOKENS.map((t) => style.getPropertyValue(t)).filter((f) => f.length > 0);
  await Promise.allSettled(families.map((family) => fonts.load(`${FONT_PROBE_PX}px ${family}`, sample)));
  await fonts.ready;
}

export function createDomMeasurer(sample: string): MeasurerFactory {
  return async (size: Size): Promise<Measurer> => {
    await loadFonts(sample);
    const m = metricsFor(size);
    const host = document.createElement("div");
    host.className = "quran-measure";
    host.setAttribute("aria-hidden", "true");
    host.style.width = `${m.columnWidth}px`;
    document.body.append(host);
    return {
      bodyHeight: bodyHeight(m),
      heights(items: PageItem[]) {
        host.replaceChildren(...items.map((it) => buildItem(document, it, m)));
        return Array.from(host.children, (el) => el.getBoundingClientRect().height);
      },
      dispose() {
        host.remove();
      },
    };
  };
}

type FactoryMaker = (sample: string) => MeasurerFactory;
let override: FactoryMaker | null = null;

/** Tests only: replace the measurer (null restores the DOM one). */
export function setMeasurerFactory(maker: FactoryMaker | null): void {
  override = maker;
}

export function measurerFactory(sample: string): MeasurerFactory {
  return (override ?? createDomMeasurer)(sample);
}

/**
 * Turns of the event loop between slices of work. Elapsed time comes from the monotonic
 * `performance.now()` (an interval, not a date); callers may pass their own.
 */
export function defaultScheduler(cancelled?: () => boolean): Scheduler {
  return {
    now: () => performance.now(),
    yieldTurn: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
    sliceMs: PAGINATE_SLICE_MS,
    cancelled,
  };
}
