/**
 * The error catalogue: every user-visible failure is one sentence plus a short code
 * (PRD "Error format", US-003-AC1). The same code goes to the log (US-003-AC2).
 *
 * Other areas append their codes here. A sentence never holds page, verse or PDF content.
 * A repo test (tests/repo/us-003-error-literals.test.ts) forbids building "Code X-Y" anywhere
 * else in src/.
 */
export const ERROR_SENTENCES = {
  "CONFIG-CORRUPT": "Settings file was damaged and has been reset.",
  "CONFIG-NEWER": "Settings were made by a newer version.",
  "CONFIG-SAVE": "Settings could not be saved.",
  "CONFIG-READ": "Settings could not be read, so the default settings are in use.",
  "NAV-TYPE": "Unsupported item.",
  "LOG-OPEN": "The log folder could not be opened.",
  "DISPLAY-NONE": "No screen to send to. Connect a display or turn on the big-window option.",
  "DISPLAY-WINDOW": "The audience window could not be placed on a display.",
  // Session 5: resource pages and PDF slides. `{n}` and `{slot}` are filled by `fillMessage`.
  "PAGE-URL-SCHEME": "Only http and https links can be opened. Check this link in Settings.",
  "PAGE-OFFLINE": "This page needs internet and has not been saved for offline.",
  "PAGE-404": "This page was not found. Check its link in Settings.",
  "PAGE-FETCH-TIMEOUT": "The page took too long to load.",
  "PAGE-HTTP": "The website could not send this page right now.",
  "PAGE-EMPTY": "Nothing readable was found on this page.",
  "SLIDE-IMG": "Slide {n} could not be loaded.",
  "PDF-NONE": "No PDF chosen for {slot}. Choose one in Settings.",
  "PDF-MISSING": "The saved PDF could not be opened. Choose it again in Settings.",
  "PDF-INVALID": "This file is not a PDF the app can open.",
  "PDF-SAVE": "The PDF could not be copied, so the slot was not changed.",
  "PDF-PAGE": "This page of the PDF could not be shown.",
  // Session 6: the offline cache.
  "CACHE-WRITE": "This could not be saved for offline.",
  // Session 7: the bundled Quran data failed its check at start (US-019-AC5).
  "QURAN-DATA": "Quran data failed its check. Reinstall the app.",
  // Session 7: the system browser could not be opened for a credit link (US-027-AC1).
  "OPEN-URL": "The link could not be opened in the browser.",
  // Session 8: the Sunnah surface (US-037-AC4).
  "SUNNAH-NAV": "This address is not allowed in hadith search.",
  "SUNNAH-OFFLINE": "Hadith search needs internet.",
  "SUNNAH-LOAD": "sunnah.com did not load.",
  "SHOT-CAPTURE": "Could not capture the window. On Mac, allow Screen Recording for Revamp Presenter in System Settings.",
  "SHOT-COPY": "Could not copy the selection.",
  // Session 9: the update check and install (US-045-AC4, AC7; US-046-AC2, AC3).
  "UPDATE-CHECK": "Could not check.",
  "UPDATE-DOWNLOAD": "Update could not be downloaded.",
  "UPDATE-SIGNATURE": "Update failed its safety check.",
  // Session 17: the Resources view (Alfian's request, 4 December 2026), as SUNNAH-NAV, -OFFLINE, -LOAD.
  "RESOURCES-NAV": "This address is not allowed in the resource library.",
  "RESOURCES-OFFLINE": "The resource library needs internet.",
  "RESOURCES-LOAD": "The resource library did not load.",
  // Session 17: the Qasidah PDF bundled with the app could not be read or opened.
  "QASIDAH-PDF": "The qasidah slides could not be opened. Reinstall the app.",
  // Session 20 (Alfian's request, 5 December 2026): qasidahs added in the app from a PDF.
  "QASIDAH-ADD": "The PDF could not be copied, so no qasidah was added.",
  "QASIDAH-REMOVE": "The qasidah could not be removed.",
  "QASIDAH-FILE": "This added qasidah's PDF could not be opened. Remove it and add it again.",
  // Session 26: tablet displays (PRD "Shared contracts", US-050-AC7, US-053, US-056-AC2).
  // `{port}` is filled by `fillMessage` (`src/slides/strings.ts`).
  "REMOTE-PORT": "Tablet displays could not start: port {port} is used by another program.",
  "REMOTE-NO-NETWORK": "This laptop is not on a network.",
  "REMOTE-START": "Tablet displays could not start.",
  "REMOTE-NAME": "The name address is not available here. Use a number address.",
  // US-059: PDFs uploaded on the PDFs page.
  "UPLOAD-ADD": "The PDF could not be copied, so it was not added.",
  "UPLOAD-REMOVE": "The PDF could not be removed.",
  "UPLOAD-FILE": "This PDF could not be opened. Remove it and add it again.",
  // US-060: the Resources list could not be read from the website.
  "RESOURCES-SYNC": "The website's list could not be read, so this is the saved list.",
} as const;

export type ErrorCode = keyof typeof ERROR_SENTENCES;

/** "<sentence> Code <CODE>." exactly as the PRD writes it. */
export function userMessage(code: ErrorCode): string {
  return `${ERROR_SENTENCES[code]} Code ${code}.`;
}

/** True only for a code in the catalogue (not for inherited names such as "toString"). */
export function isErrorCode(value: string): value is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_SENTENCES, value);
}

/** What kind of failure a log line records, from a closed list (never free text). */
export const LOG_KINDS = ["renamed", "unreadable", "unknown-type"] as const;
export type LogKind = (typeof LOG_KINDS)[number];

/**
 * The technical detail that goes to the log with a code (US-003-AC2). Metadata only: there is
 * no free-text field, so page HTML, verse text and PDF contents cannot reach a log line
 * (US-003-AC4). `src/log/format.ts` checks every field again at run time and drops a field
 * that does not have its expected shape.
 */
export interface ErrorDetail {
  /** An http or https URL (printable ASCII, no spaces, no markup). */
  url?: string;
  /** An HTTP status. */
  status?: number;
  /** The code prefix of a bridge error, for example `CONFIG-NEWER` in "CONFIG-NEWER: ...". */
  cause?: string;
  /** The OS error number, for example 28 from "(os error 28)". */
  os?: number;
  /** Byte length (UTF-8) of the failing payload or error message. Never the bytes. */
  bytes?: number;
  kind?: LogKind;
  /** A `configVersion`. */
  version?: number;
  /** A number such as N in `config.corrupt-N.json`. */
  index?: number;
  /** A resource node id (letters, digits, "-" and "_"). */
  node?: string;
}

const CAUSE = /^([A-Z]+(?:-[A-Z0-9]+)+):/;
const OS_ERROR = /\(os error (\d{1,6})\)/;

/** UTF-8 byte length, counted by code point (no encoder needed). */
export function utf8Length(text: string): number {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/**
 * The detail to log for a caught error: its code prefix, OS error number and byte length.
 * The message itself is never kept, whatever it holds.
 */
export function detailFromError(e: unknown): ErrorDetail {
  const message = e instanceof Error ? e.message : String(e);
  const detail: ErrorDetail = {};
  const cause = CAUSE.exec(message);
  if (cause) detail.cause = cause[1];
  const os = OS_ERROR.exec(message);
  if (os) detail.os = Number(os[1]);
  detail.bytes = utf8Length(message);
  return detail;
}
