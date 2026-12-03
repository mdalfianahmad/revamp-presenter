/**
 * Pages of a live `quran` payload at one audience size. The audience page and the host runtime
 * call this same function, so both agree on the pages for the audience size.
 */
import type { QuranPayload } from "../presenting/types";
import type { Page, Size } from "./layout";
import { defaultScheduler, measurerFactory } from "./measure";
import { paginate, type Scheduler } from "./paginate";
import { payloadExtras } from "./payload";

/** Characters of verse text handed to the font loader so the faces that cover it load. */
const FONT_SAMPLE_CHARS = 400;

/** Identifies what the pages depend on: the content, its text mode and scale, and the size. */
export function pagesKey(payload: QuranPayload, size: Size): string {
  const { seq } = payloadExtras(payload);
  const v = payload.verses;
  const content = seq !== null ? `#${seq}` : `${v.length}:${v[0]?.surah}:${v[0]?.ayah}:${v[v.length - 1]?.surah}:${v[v.length - 1]?.ayah}`;
  return `${content}|${payload.textMode}|${payload.scale}|${size.width}x${size.height}`;
}

export async function paginatePayload(payload: QuranPayload, size: Size, sched: Scheduler = defaultScheduler()): Promise<Page[]> {
  const first = payload.verses[0];
  const sample = first ? `${first.arabic}${first.translation ?? ""}`.slice(0, FONT_SAMPLE_CHARS) : "";
  const measurer = await measurerFactory(sample)(size);
  try {
    return await paginate({ verses: payload.verses, textMode: payload.textMode, scale: payload.scale, names: payloadExtras(payload).names }, measurer, sched);
  } finally {
    measurer.dispose();
  }
}
