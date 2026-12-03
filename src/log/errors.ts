/**
 * The error catalogue: every user-visible failure is one sentence plus a short code
 * (PRD "Error format"). The same code goes to the log (US-003-AC2).
 *
 * Other areas append their own codes here; the sentence never contains page, verse or PDF
 * content.
 */
export const ERROR_SENTENCES = {
  "CONFIG-CORRUPT": "Settings file was damaged and has been reset.",
  "CONFIG-NEWER": "Settings were made by a newer version.",
  "CONFIG-SAVE": "Settings could not be saved.",
  "CONFIG-READ": "Settings could not be read, so the default settings are in use.",
  "NAV-TYPE": "Unsupported item.",
  "LOG-OPEN": "The log folder could not be opened.",
} as const;

export type ErrorCode = keyof typeof ERROR_SENTENCES;

/** "<sentence> Code <CODE>." exactly as the PRD writes it. */
export function userMessage(code: ErrorCode): string {
  return `${ERROR_SENTENCES[code]} Code ${code}.`;
}

export function isErrorCode(value: string): value is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_SENTENCES, value);
}

/** The technical detail that goes to the log with a code. Only these fields exist. */
export interface ErrorDetail {
  url?: string;
  status?: number | string;
  osError?: string;
  /** Short free text about the failure. Never page, verse or PDF content. */
  note?: string;
}
