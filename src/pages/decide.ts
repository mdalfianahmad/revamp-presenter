/** Which view a page opens in (US-011-AC4, AC5). */
import type { ExtractedPage } from "./extract";

export type PageViewKind = "slides" | "text";
export type RenderMode = "auto" | "slides" | "text";

/**
 * `slides` or `text` force the view. Under `auto` (the default) a page with one or more content
 * images opens as slides, even when it also has text (AC5); a page with none opens as text.
 * A page forced to `slides` that has no content image has no slide to show, so it opens as text
 * (session 12: READ/NOR item 9 is seeded as slides, and its page on the site has text only).
 */
export function chooseView(render: RenderMode | undefined, page: ExtractedPage): PageViewKind {
  if (render === "text") return "text";
  return page.images.length > 0 ? "slides" : "text";
}
