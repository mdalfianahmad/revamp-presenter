/**
 * Quran view wording: the one module that owns these labels (CLAUDE.md). Surah names never come
 * from here; they are read from the metadata file (US-019-AC7). `{n}`-style holes are filled by
 * `fill`.
 */
export const QURAN_STRINGS = {
  heading: "Quran",
  modes: { surah: "Whole surah", juz: "Juz", verses: "Pick verses" },
  modesLabel: "Show",
  textModes: { ar: "Arabic only", "ar+tr": "Arabic + translation" },
  textModesLabel: "Text",
  /** UI-D9: one translation, a fixed label. */
  translation: "Saheeh International",
  inputLabel: { surah: "Surah", juz: "Juz", verses: "Surah:verses" },
  inputHint: { surah: "number or name", juz: "1–30", verses: "e.g. 18:10-12" },
  matchesLabel: "Matching surahs",
  chipsLabel: "Quick surahs",
  noSuchSurah: "No such surah",
  juzRange: "Juz is {min} to {max}",
  verseForm: "Use the form 18:10-12",
  verseCount: "Surah {surah} has {count} verses",
  select: "Select {ref}",
  selected: { one: "{n} verse selected", many: "{n} verses selected" },
  footerSurah: "Whole surah · {tname} ({n})",
  footerJuz: "Juz {n}",
  /** Titles of live content (the control bar shows them). */
  titleSurah: "{tname} ({n})",
  titleJuz: "Juz {n}",
  titleVerses: "{tname} {range}",
  loading: "Loading the Quran…",
  bookmark: {
    label: "Bookmark",
    none: "No bookmark",
    shown: "Bookmark {ref}",
    set: "Set bookmark",
    resume: "Resume from bookmark",
    confirm: "Replace bookmark {old} with {new}?",
    replace: "Replace",
    cancel: "Cancel",
  },
  /** Separators in references and headers. */
  rangeDash: "–",
  headerSeparator: " · ",
  headerJoin: " | ",
} as const;

/** Fill `{key}` holes in a label. */
export function fill(template: string, values: Record<string, string | number>): string {
  let out = template;
  for (const [k, v] of Object.entries(values)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

export const verseRef = (v: { surah: number; ayah: number }) => `${v.surah}:${v.ayah}`;
