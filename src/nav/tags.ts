/** Itinerary and hub tags (US-009-AC1). */
import type { ResourceNode } from "../config/schema";
import { NAV_STRINGS } from "./strings";

/** What a `page` turned out to be once it has been fetched (US-009-AC5, owned by session 5/6). */
export type FoundKind = "slides" | "text";

/**
 * "Slides", "Page" or "Quran" for an itinerary item. A `page` with `render: auto` is "Page"
 * until a fetch has found out what it is (`found`).
 */
export function itemTag(node: ResourceNode, found?: FoundKind): string {
  switch (node.type) {
    case "quran":
      return NAV_STRINGS.tags.quran;
    case "pdf":
      return NAV_STRINGS.tags.pdf;
    case "menu":
      return (node as { layout?: string }).layout === "list" ? NAV_STRINGS.tags.list : NAV_STRINGS.tags.menu;
    case "page": {
      const render = (node as { render?: string }).render ?? "auto";
      const kind = render === "auto" ? found : render;
      return kind === "slides" ? NAV_STRINGS.tags.slides : NAV_STRINGS.tags.page;
    }
    default:
      return "";
  }
}
