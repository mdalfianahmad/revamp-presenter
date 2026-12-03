/**
 * One log line: `<ISO timestamp> <CODE> url=.. status=.. cause=.. os=.. bytes=.. kind=..
 * version=.. index=.. node=..` (US-003-AC2).
 *
 * US-003-AC4: logs never contain page HTML, verse text or PDF contents. The detail is metadata
 * only (`ErrorDetail` has no free-text field), and every field is checked here at run time: a
 * number must be a whole number, a URL printable ASCII http(s) with no markup characters, a
 * code or id a short token, a kind one of `LOG_KINDS`. A field that fails is left out, so
 * content passed in by mistake is dropped, not cut or masked.
 */
import { isErrorCode, LOG_KINDS, type ErrorCode, type ErrorDetail } from "./errors";

export const LOG_URL_LIMIT = 300;

const URL_SHAPE = /^https?:\/\/[!#-;=?-~]+$/; // printable ASCII without space, quote, < or >
const CAUSE_SHAPE = /^[A-Z]+(?:-[A-Z0-9]+)+$/;
const NODE_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const matches = (v: unknown, shape: RegExp): v is string => typeof v === "string" && shape.test(v);

export function formatLogLine(timestamp: Date, code: ErrorCode, detail: ErrorDetail = {}): string {
  const parts = [timestamp.toISOString(), isErrorCode(code) ? code : "UNKNOWN"];
  const d = detail as Record<string, unknown>;
  if (matches(d.url, URL_SHAPE) && d.url.length <= LOG_URL_LIMIT) parts.push(`url=${d.url}`);
  if (whole(d.status)) parts.push(`status=${d.status}`);
  if (matches(d.cause, CAUSE_SHAPE) && d.cause.length <= 40) parts.push(`cause=${d.cause}`);
  if (whole(d.os)) parts.push(`os=${d.os}`);
  if (whole(d.bytes)) parts.push(`bytes=${d.bytes}`);
  if (typeof d.kind === "string" && (LOG_KINDS as readonly string[]).includes(d.kind)) parts.push(`kind=${d.kind}`);
  if (whole(d.version)) parts.push(`version=${d.version}`);
  if (whole(d.index)) parts.push(`index=${d.index}`);
  if (matches(d.node, NODE_SHAPE)) parts.push(`node=${d.node}`);
  return parts.join(" ");
}
