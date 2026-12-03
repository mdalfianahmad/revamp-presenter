// STUB (US-003 test-first rewrite): same exports, no behaviour.
export type ErrorCode = "CONFIG-CORRUPT" | "CONFIG-NEWER" | "CONFIG-SAVE" | "CONFIG-READ" | "NAV-TYPE" | "LOG-OPEN";

export const ERROR_SENTENCES = {} as Record<ErrorCode, string>;

export function userMessage(_code: ErrorCode): string {
  return "";
}

export function isErrorCode(_value: string): _value is ErrorCode {
  return false;
}

export interface ErrorDetail {
  url?: string;
  status?: number | string;
  osError?: string;
  note?: string;
}
