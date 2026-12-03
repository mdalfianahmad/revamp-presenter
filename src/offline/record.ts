/**
 * What the offline cache stores for a page (US-043): the page as extracted and what it was found
 * to be, inside the record the native side stamps with the fetch date. The strings are stored
 * and returned exactly as they are (PRD "Text rule"): JSON in, JSON out, nothing rewritten.
 */
import type { FoundKind } from "../nav/tags";
import type { ExtractedPage } from "../pages/extract";

/** A cached page: the page, what it was found to be, and the date it was saved (ISO 8601). */
export interface PageEntry {
  page: ExtractedPage;
  found: FoundKind;
  fetchedAt: string;
}

/** The JSON text handed to `cachePagePut`. */
export function encodeBody(page: ExtractedPage, found: FoundKind): string {
  return JSON.stringify({ found, page: { title: page.title, html: page.html, images: page.images } });
}

const isString = (v: unknown): v is string => typeof v === "string";

/**
 * The entry in a stored record, or null when the text is not a record for `url` of the shape
 * `encodeBody` writes (a damaged copy reads as no copy).
 */
export function parseRecord(text: string, url: string): PageEntry | null {
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof record !== "object" || record === null) return null;
  const { url: stored, fetchedAt, body } = record as { url?: unknown; fetchedAt?: unknown; body?: unknown };
  if (stored !== url || !isString(fetchedAt) || typeof body !== "object" || body === null) return null;
  const { found, page } = body as { found?: unknown; page?: unknown };
  if (found !== "slides" && found !== "text") return null;
  if (typeof page !== "object" || page === null) return null;
  const { title, html, images } = page as { title?: unknown; html?: unknown; images?: unknown };
  if (!isString(title) || !isString(html) || !Array.isArray(images) || !images.every(isString)) return null;
  return { page: { title, html, images }, found, fetchedAt };
}

/** True when two pages hold the same title, content and images, in the same order. */
export function samePage(a: ExtractedPage, b: ExtractedPage): boolean {
  return a.title === b.title && a.html === b.html && a.images.length === b.images.length && a.images.every((u, i) => u === b.images[i]);
}
