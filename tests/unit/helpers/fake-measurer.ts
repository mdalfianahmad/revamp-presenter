// Test helper (session 7): a measurer without layout. A block's height grows with its text and
// its scale, so packing, shrinking and cutting can be checked exactly in jsdom.
import type { PageItem } from "../../../src/quran/layout";
import type { Measurer, MeasurerFactory, Scheduler } from "../../../src/quran/paginate";

/** Height of a block: one unit per character of every text it holds, times its scale. */
export function fakeHeight(it: PageItem): number {
  const chars = (it.basmalah?.length ?? 0) + (it.arabic?.length ?? 0) + (it.translation?.length ?? 0) + (it.heading ? 10 : 0);
  return (chars * it.scale) / 100;
}

export function fakeMeasurer(bodyHeight: number, calls?: PageItem[][]): Measurer {
  return {
    bodyHeight,
    heights(items) {
      calls?.push(items);
      return items.map(fakeHeight);
    },
    dispose() {},
  };
}

export const fakeFactory = (bodyHeight: number): MeasurerFactory => async () => fakeMeasurer(bodyHeight);

/** A scheduler on a fake clock that never yields (slices are as long as the work). */
export const noYield: Scheduler = { now: () => 0, yieldTurn: async () => undefined, sliceMs: Infinity };
