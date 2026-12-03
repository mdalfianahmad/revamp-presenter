/**
 * One log line: `<ISO timestamp> <CODE> url=<..> status=<..> os=<..> note=<..>` (US-003-AC2).
 *
 * US-003-AC4: logs never contain page HTML, verse text or PDF contents. The detail type only
 * has fields for a URL, a status, an OS error and a short note; every field is cut to a fixed
 * length, and a field that looks like markup or contains Arabic-script text is replaced by
 * a placeholder instead of being written.
 */
import type { ErrorCode, ErrorDetail } from "./errors";

export const LOG_FIELD_LIMIT = 200;
export const LOG_URL_LIMIT = 300;
export const OMITTED = "[content omitted]";

function isArabicScript(code: number): boolean {
  return (
    (code >= 0x0600 && code <= 0x06ff) ||
    (code >= 0x0750 && code <= 0x077f) ||
    (code >= 0x08a0 && code <= 0x08ff) ||
    (code >= 0xfb50 && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfeff)
  );
}

function looksLikeMarkup(text: string): boolean {
  for (let i = 0; i < text.length - 1; i++) {
    if (text[i] !== "<") continue;
    const next = text.charCodeAt(i + 1);
    const isLetter = (next >= 65 && next <= 90) || (next >= 97 && next <= 122);
    if (isLetter || text[i + 1] === "/" || text[i + 1] === "!" || text[i + 1] === "?") return true;
  }
  return false;
}

function hasArabic(text: string): boolean {
  for (let i = 0; i < text.length; i++) if (isArabicScript(text.charCodeAt(i))) return true;
  return false;
}

/** One line, bounded, and never page, verse or PDF content. */
export function safeField(value: string, limit: number = LOG_FIELD_LIMIT): string {
  if (looksLikeMarkup(value) || hasArabic(value)) return OMITTED;
  let out = "";
  for (const ch of value) out += ch === "\n" || ch === "\r" || ch === "\t" ? " " : ch;
  return out.length > limit ? `${out.slice(0, limit)}...` : out;
}

export function formatLogLine(timestamp: Date, code: ErrorCode, detail: ErrorDetail = {}): string {
  const parts: string[] = [timestamp.toISOString(), code];
  if (detail.url !== undefined) parts.push(`url=${safeField(detail.url, LOG_URL_LIMIT)}`);
  if (detail.status !== undefined) parts.push(`status=${safeField(String(detail.status))}`);
  if (detail.osError !== undefined) parts.push(`os=${safeField(detail.osError)}`);
  if (detail.note !== undefined) parts.push(`note=${safeField(detail.note)}`);
  return parts.join(" ");
}
