/**
 * Extraction (US-011-AC2, AC3): from a fetched page, the title, the main content and the slide
 * images. Works on the `?format=json` answer (its `mainContent`) or, as the fallback, on the
 * page's HTML. Parsing uses `DOMParser`, an inert document: no script runs, nothing loads.
 *
 * The content returned is still untrusted HTML: it is sanitised (`sanitize.ts`) before it is
 * shown. Text is kept exactly as stored (PRD "Text rule"): nodes are removed, never rewritten.
 */
import { isContentImage, withoutQuery } from "./url";

export interface ExtractedPage {
  /** The page title, exactly as stored; "" when there is none. */
  title: string;
  /** The page's main content as HTML (no header, navigation, footer, cookie banner or script). */
  html: string;
  /** Content images on the content image host, in page order, without duplicates. */
  images: string[];
}

/** Where the main content is in a full HTML page, most specific first. */
const MAIN_SELECTORS = ['[data-content-field="main-content"]', "main", "article", "body"];

/** Never part of the main content (US-011-AC3). */
const REMOVED = [
  "script", "style", "noscript", "template", "link", "meta", "iframe", "object", "embed", "form",
  "header", "nav", "footer", "aside", "dialog",
  '[class*="cookie" i]', '[id*="cookie" i]', '[class*="announcement" i]',
].join(",");

/** Image attributes that carry the image URL in Squarespace galleries. */
const IMAGE_ATTRS = ["src", "data-src", "data-image"];

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

/** Content images in document order, deduplicated by URL without its query string. */
function contentImages(root: ParentNode): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  // Gallery images are also written inside <noscript>; an inert document parses it as markup.
  for (const img of Array.from(root.querySelectorAll("img"))) {
    for (const attr of IMAGE_ATTRS) {
      const url = img.getAttribute(attr);
      if (!url || !isContentImage(url)) continue;
      const key = withoutQuery(url);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(url);
    }
  }
  return out;
}

function fromJson(body: string): { title: string; content: Element } | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const { mainContent, collection } = data as { mainContent?: unknown; collection?: { title?: unknown } };
  if (typeof mainContent !== "string") return null;
  const title = typeof collection?.title === "string" ? collection.title : "";
  return { title, content: parse(mainContent).body };
}

function fromHtml(body: string): { title: string; content: Element } {
  const doc = parse(body);
  const content = MAIN_SELECTORS.map((s) => doc.querySelector(s)).find((e): e is Element => e !== null) ?? doc.body;
  const h1 = content.querySelector("h1")?.textContent ?? "";
  const title = h1 !== "" ? h1 : (doc.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? doc.title);
  return { title, content };
}

/** True when `body` looks like the JSON form of a page. */
function looksLikeJson(body: string, contentType: string): boolean {
  return /json/i.test(contentType) || body.trimStart().startsWith("{");
}

function finish(found: { title: string; content: Element }): ExtractedPage {
  const { title, content } = found;
  const images = contentImages(content);
  for (const el of Array.from(content.querySelectorAll(REMOVED))) el.remove();
  return { title, html: content.innerHTML, images };
}

/** From the JSON form of a page; null when it is not JSON with a `mainContent` string. */
export function extractJson(body: string): ExtractedPage | null {
  const found = fromJson(body);
  return found ? finish(found) : null;
}

/** From the page's HTML (the fallback). */
export function extractHtml(body: string): ExtractedPage {
  return finish(fromHtml(body));
}

/**
 * The title, main content and slide images of a fetched page, by its content type. Null when
 * the body is the JSON form without `mainContent` (the caller then fetches the HTML page).
 */
export function extractPage(body: string, contentType: string): ExtractedPage | null {
  return looksLikeJson(body, contentType) ? extractJson(body) : extractHtml(body);
}

/** True when the page has no title, no text and no images (US-015-AC4). */
export function isEmptyPage(page: ExtractedPage): boolean {
  if (page.images.length > 0) return false;
  if (/\S/.test(page.title)) return false;
  return !/\S/.test(parse(page.html).body.textContent ?? "");
}
