/**
 * One log line: `<ISO timestamp> <CODE> url=.. status=.. os=.. note=..` (US-003-AC2).
 *
 * US-003-AC4: logs never contain page HTML, verse text or PDF contents. The detail only has
 * fields for a URL, a status, an OS error and a short note. A field that looks like markup or
 * holds Arabic-script text is replaced by OMITTED; every field is one line and cut to a bound.
 * The log is technical text, so this is not the verse "Text rule": verse text is never shown
 * from here, it is dropped.
 */
import type { ErrorCode, ErrorDetail } from "./errors";

export const LOG_FIELD_LIMIT = 200;
export const LOG_URL_LIMIT = 300;
export const OMITTED = "[content omitted]";

/** Arabic, Arabic Supplement, Arabic Extended-A, Presentation Forms-A and -B. */
const ARABIC_RANGES: readonly [number, number][] = [
  [0x0600, 0x06ff],
  [0x0750, 0x077f],
  [0x08a0, 0x08ff],
  [0xfb50, 0xfdff],
  [0xfe70, 0xfeff],
];

function hasArabic(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (ARABIC_RANGES.some(([lo, hi]) => c >= lo && c <= hi)) return true;
  }
  return false;
}

/** "<" followed by a letter, "/", "!" or "?" starts a tag; "3 < 5" does not. */
function looksLikeMarkup(text: string): boolean {
  for (let i = 0; i + 1 < text.length; i++) {
    if (text[i] !== "<") continue;
    const n = text[i + 1];
    if ((n >= "a" && n <= "z") || (n >= "A" && n <= "Z") || n === "/" || n === "!" || n === "?") return true;
  }
  return false;
}

/** One line, bounded, and never page, verse or PDF content. */
export function safeField(value: string, limit: number = LOG_FIELD_LIMIT): string {
  if (looksLikeMarkup(value) || hasArabic(value)) return OMITTED;
  let line = "";
  for (const ch of value) line += ch === "\n" || ch === "\r" || ch === "\t" ? " " : ch;
  return line.length > limit ? `${line.slice(0, limit)}...` : line;
}

export function formatLogLine(timestamp: Date, code: ErrorCode, detail: ErrorDetail = {}): string {
  const parts = [timestamp.toISOString(), code];
  if (detail.url !== undefined) parts.push(`url=${safeField(detail.url, LOG_URL_LIMIT)}`);
  if (detail.status !== undefined) parts.push(`status=${safeField(String(detail.status))}`);
  if (detail.osError !== undefined) parts.push(`os=${safeField(detail.osError)}`);
  if (detail.note !== undefined) parts.push(`note=${safeField(detail.note)}`);
  return parts.join(" ");
}
