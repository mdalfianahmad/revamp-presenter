/**
 * Which live controls apply to which kind (PRD Content kinds table: Paged, Scrolls, Zooms).
 * The control bar disables the rest (US-029-AC3); the reducer ignores them.
 */
import type { ContentKind } from "./types";

export const KIND_CONTROLS: Record<ContentKind, { paged: boolean; scrolls: boolean; zooms: boolean }> = {
  slides: { paged: true, scrolls: false, zooms: false },
  pdf: { paged: true, scrolls: false, zooms: false },
  text: { paged: false, scrolls: true, zooms: true },
  quran: { paged: true, scrolls: false, zooms: true },
  image: { paged: false, scrolls: false, zooms: false },
};
