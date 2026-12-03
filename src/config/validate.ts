/**
 * Field validation for the resource list editor (US-041-AC3, AC4, AC5). Each validator
 * returns null when the value is acceptable, else the sentence to show inline. Nothing is
 * saved while a validator returns a message.
 */
import { isSurahNumber, SURAH_MAX, SURAH_MIN } from "./schema";

export const FIELD_MESSAGES = {
  url: "Enter a full link starting with https://",
  surah: `Enter a surah number from ${SURAH_MIN} to ${SURAH_MAX}.`,
  label: "Enter a name.",
} as const;

export function validateUrl(value: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return FIELD_MESSAGES.url;
  }
  const okProtocol = parsed.protocol === "https:" || parsed.protocol === "http:";
  return okProtocol && parsed.hostname.length > 0 && value.startsWith(parsed.protocol) ? null : FIELD_MESSAGES.url;
}

export function validateLabel(value: string): string | null {
  return value.trim().length > 0 ? null : FIELD_MESSAGES.label;
}

const isDigits = (v: string) => v.length > 0 && [...v].every((ch) => ch >= "0" && ch <= "9");

/** Whole surah numbers only (`SURAH_MIN` to `SURAH_MAX`). */
export function parseSurah(value: string): number | null {
  if (!isDigits(value)) return null;
  const n = Number(value);
  return isSurahNumber(n) ? n : null;
}

export function validateSurah(value: string): string | null {
  return parseSurah(value) === null ? FIELD_MESSAGES.surah : null;
}
