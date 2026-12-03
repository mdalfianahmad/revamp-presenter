/** Which view a page opens in (US-011-AC4, AC5). */
import type { ExtractedPage } from "./extract";

export type PageViewKind = "slides" | "text";
export type RenderMode = "auto" | "slides" | "text";

/**
 * `slides` or `text` force the view. Under `auto` (the default) a page with one or more content
 * images opens as slides, even when it also has text (AC5); a page with none opens as text.
 */
export function chooseView(render: RenderMode | undefined, page: ExtractedPage): PageViewKind {
  if (render === "slides" || render === "text") return render;
  return page.images.length > 0 ? "slides" : "text";
}
