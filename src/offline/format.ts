/**
 * How the offline cache shows dates and sizes. A date is always a stored timestamp: nothing here
 * reads the system clock (CLAUDE.md). It is shown in the person's local time, "3 Dec 2026, 18:00".
 */
import { fillMessage } from "../slides/strings";
import { OFFLINE_STRINGS as S } from "./strings";

const two = (n: number) => String(n).padStart(2, "0");

/** A stored ISO timestamp as a local date and time; the text itself when it is not a date. */
export function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return fillMessage(S.date, { d: d.getDate(), month: S.months[d.getMonth()], y: d.getFullYear(), time: `${two(d.getHours())}:${two(d.getMinutes())}` });
}

/** "0 B", "512 B", "1.5 KB", "3.2 MB": one decimal above bytes, units of 1024. */
export function formatSize(bytes: number): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < S.units.length - 1) {
    value /= 1024;
    unit++;
  }
  return unit === 0 ? `${Math.round(value)} ${S.units[0]}` : `${value.toFixed(1)} ${S.units[unit]}`;
}

/** "1 page", "2 pages": the singular for exactly one. */
export function count(forms: { one: string; other: string }, n: number): string {
  return fillMessage(n === 1 ? forms.one : forms.other, { n });
}
