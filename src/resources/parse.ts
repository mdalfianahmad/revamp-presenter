/**
 * Reads the website's list pages: the library (US-060: its categories, their subgroups and the pages
 * they link to), pages whose text is a list of links (US-061), and pages of links under headings (US-062). The one module that knows the page's markup. `DOMParser` gives an inert document: no script runs
 * and nothing loads; only text and link addresses are taken from it.
 */
import type { ResourceSite } from "../config/schema";

const SELECTORS = {
  section: "section[data-category]",
  item: "a.rr-card, a.rr-collection",
  itemLabel: ".rr-card-text, h3",
  group: ".rr-subgroup",
  groupTitle: ".rr-subgroup-title",
  /** Links in the page's own text blocks: not its header, menus or footer. */
  textLink: '[data-content-field="main-content"] .sqs-html-content a[href]',
  /** US-062: headings and links of the page's own text blocks, on a page made of several sections. */
  headedText: "main .sqs-html-content :is(h1, h2, h3, h4, a[href])",
} as const;

/** The one category a page of links has (`site.sections[].category`). */
const LINKS_CATEGORY = "links";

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

/** US-061: a page of links as one category with one group; an address linked twice counts once. */
function parseLinks(html: string, base: string): SiteSection[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const items = new Map<string, SiteItem>();
  for (const a of doc.querySelectorAll(SELECTORS.textLink)) {
    const url = pageUrl(a.getAttribute("href"), base);
    const label = textOf(a);
    if (url && label && !items.has(url)) items.set(url, { url, label });
  }
  return items.size === 0 ? [] : [{ category: LINKS_CATEGORY, groups: [{ label: null, items: [...items.values()] }] }];
}

/** US-062: a page of links under headings: each heading is a category with the links that follow it. */
function parseHeadings(html: string, base: string): SiteSection[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const sections: { category: string; items: SiteItem[] }[] = [];
  for (const el of doc.querySelectorAll(SELECTORS.headedText)) {
    const label = textOf(el);
    if (el.localName !== "a") {
      sections.push({ category: label, items: [] });
      continue;
    }
    const url = pageUrl(el.getAttribute("href"), base);
    const section = sections[sections.length - 1];
    if (url && label && section && !section.items.some((i) => i.url === url)) section.items.push({ url, label });
  }
  return sections.filter((s) => s.items.length > 0).map(({ category, items }) => ({ category, groups: [{ label: null, items }] }));
}

const PARSERS = { library: parseLibrary, links: parseLinks, headings: parseHeadings } as const;

/** Read a followed page by the layout its list names. */
export function parseSite(html: string, site: Pick<ResourceSite, "url" | "format">): SiteSection[] {
  const parser = PARSERS[site.format ?? "library"] ?? parseLibrary;
  return parser(html, site.url);
}
