/**
 * Reads the website's library page (US-060): its categories, their subgroups and the pages they link
 * to. The one module that knows the page's markup. `DOMParser` gives an inert document: no script runs
 * and nothing loads; only text and link addresses are taken from it.
 */
const SELECTORS = {
  section: "section[data-category]",
  item: "a.rr-card, a.rr-collection",
  itemLabel: ".rr-card-text, h3",
  group: ".rr-subgroup",
  groupTitle: ".rr-subgroup-title",
} as const;

export interface SiteItem {
  url: string;
  label: string;
}

/** A subgroup and its pages; `label` null for pages directly in the category. */
export interface SiteGroup {
  label: string | null;
  items: SiteItem[];
}

export interface SiteSection {
  category: string;
  groups: SiteGroup[];
}

/** A label as the browser shows it: markup's line breaks and runs of spaces are one space. */
const textOf = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** The address of a page on the same site, or null (another site, a file, or no address). */
function pageUrl(href: string | null, base: string): string | null {
  if (!href || href.startsWith("#")) return null;
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (url.origin !== new URL(base).origin || /\.[a-z0-9]+$/i.test(url.pathname)) return null;
  url.hash = "";
  return url.href;
}

export function parseLibrary(html: string, base: string): SiteSection[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return Array.from(doc.querySelectorAll(SELECTORS.section), (section) => {
    const groups = new Map<Element | null, SiteGroup>();
    for (const a of section.querySelectorAll(SELECTORS.item)) {
      const url = pageUrl(a.getAttribute("href"), base);
      const label = textOf(a.querySelector(SELECTORS.itemLabel));
      if (!url || !label) continue;
      const el = a.closest(SELECTORS.group);
      let group = groups.get(el);
      if (!group) groups.set(el, (group = { label: textOf(el?.querySelector(SELECTORS.groupTitle)) || null, items: [] }));
      group.items.push({ url, label });
    }
    return { category: section.getAttribute("data-category") ?? "", groups: [...groups.values()] };
  });
}
