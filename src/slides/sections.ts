/**
 * Sections of a slides page (session 24, Alfian's request of 11 December 2026: choose a section
 * of the Mawlid to go to). A section is a label and the slide it starts at. They live in config
 * `slides.sections`, keyed by the page's address, so any slides page can have them and every
 * list item that opens the same page shows the same sections. Pure: no React, no bridge.
 */

/** A usable section: its label exactly as stored, and its first slide (0-based). */
export interface SlideSection {
  label: string;
  index: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The sections of the page at `url`, a page of `count` slides, in slide order. `all` is config
 * `slides.sections` as read (untrusted shape). An entry is dropped when its label is not text or
 * is blank, when its slide (1-based) is not a whole number from 1 to `count`, or when an earlier
 * entry already starts at that slide; the others stay.
 */
export function sectionsFor(all: unknown, url: string, count: number): SlideSection[] {
  const list = isRecord(all) ? all[url] : undefined;
  if (!Array.isArray(list)) return [];
  const taken = new Set<number>();
  const out: SlideSection[] = [];
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const { label, slide } = entry;
    if (typeof label !== "string" || !/\S/.test(label)) continue;
    if (typeof slide !== "number" || !Number.isInteger(slide) || slide < 1 || slide > count) continue;
    if (taken.has(slide)) continue;
    taken.add(slide);
    out.push({ label, index: slide - 1 });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Position in `sections` (ordered) of the section holding slide `index`; -1 before the first. */
export function currentSection(sections: readonly SlideSection[], index: number): number {
  let at = -1;
  sections.forEach((s, i) => {
    if (s.index <= index) at = i;
  });
  return at;
}
