/**
 * Qasidah search (session 20, Alfian's request of 5 December 2026). Pure. The search key is DERIVED
 * for matching only and never shown: names are displayed exactly as stored (PRD "Text rule").
 *
 * Key: Unicode NFD, every combining mark dropped (Latin diacritics; Arabic harakat, shadda, sukun,
 * superscript alef and the hamza that NFD splits off its seat), lower case, the apostrophe and
 * backtick variants the site's transliterations use dropped, hyphens dropped (US-061: the site writes
 * "Al-Kholiq", the bundled PDF "Al Khaliq"), the tatweel dropped, and every space
 * dropped (some stored Arabic names keep a stray space from the PDF's text layer).
 */

/** Apostrophes, backticks, ayn and hamza modifier letters, primes. */
const APOSTROPHES = /['`´ʹʻʼʽʾʿˈˊˋ‘’‛′]/gu;
const MARKS = /\p{M}/gu;
const TATWEEL = /ـ/gu;
const HYPHENS = /[-‐‑–]/gu;
const SPACES = /\s+/gu;

/** The derived key `text` is matched on. A new string; `text` is not changed. */
export function searchKey(text: string): string {
  return text.normalize("NFD").replace(MARKS, "").toLowerCase().replace(APOSTROPHES, "").replace(HYPHENS, "").replace(TATWEEL, "").replace(SPACES, "");
}

/** What a qasidah is searched by: its names as stored. */
export interface Searchable {
  transliteration: string;
  arabic: string | null;
}

/**
 * True when `query` finds the qasidah: an empty (or blank) query finds every one; otherwise its key
 * is part of the transliteration's key, or the query is part of the stored Arabic name as typed, or
 * its key is part of the Arabic name's key.
 */
export function matchesQuery(q: Searchable, query: string): boolean {
  const key = searchKey(query);
  if (key === "") return true;
  if (searchKey(q.transliteration).includes(key)) return true;
  return q.arabic !== null && (q.arabic.includes(query) || searchKey(q.arabic).includes(key));
}
