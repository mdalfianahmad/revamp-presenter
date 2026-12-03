// STUB (US-003 test-first rewrite): same exports, no behaviour.
import type { ErrorCode, ErrorDetail } from "./errors";

export const LOG_FIELD_LIMIT = 0;
export const LOG_URL_LIMIT = 0;
export const OMITTED = "";

export function safeField(_value: string, _limit: number = LOG_FIELD_LIMIT): string {
  return "";
}

export function formatLogLine(_timestamp: Date, _code: ErrorCode, _detail: ErrorDetail = {}): string {
  return "";
}
