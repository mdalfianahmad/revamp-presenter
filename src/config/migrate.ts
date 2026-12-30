/**
 * Migrations and normalisation (US-002-AC5, AC7).
 *
 * `migrate` moves a parsed config forward one version at a time and keeps every value that
 * still exists. `normalize` then fills keys the file does not have with their defaults and
 * resets an enumerated setting that holds an impossible value. Neither removes unknown keys.
 *
 * Version history (invented by session 2 so there is a real step to test; see NOTES.md):
 * - 1: `quran.bookmark` was the text "surah:ayah"; no `display.fallbackWindow`, `sunnah`,
 *      `updates`, `pdf`.
 * - 2: `quran.bookmark` is `{surah, ayah}` or null; the keys above exist.
 * - 3 (session 23, the first real step): `sunnah.allowedHosts` holds the host of sunnah.com's bot
 *      check frame (`SUNNAH_CHECK_HOST`), so hadith search can pass the check.
 * - 4 (session 28): `remote` (tablet displays) exists, with its defaults when the file had none.
 *      The step adds that one key and touches nothing else.
 * - 5 (US-058 to US-060): the Mawlid and PDFs rail entries, the Mawlid menu, and the website page the
 *      Resources list follows, each added only when the file does not have it.
 */
import { isSurahNumber, type AppConfig, type VerseRef } from "./schema";
import { CONFIG_VERSION, MAWLID_MENU_ID, RESOURCES_LIST_ID, SUNNAH_CHECK_HOST, mawlidMenu, railEntries, resourcesSite, seedConfig, seedResources } from "./seed";
import { defaultRemote } from "../settings/cards/tablets/rules";

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Read "surah:ayah" (version 1 bookmark). Anything else is no bookmark. */
function parseVerseText(text: unknown): VerseRef | null {
  if (typeof text !== "string") return null;
  const at = text.indexOf(":");
  if (at < 1) return null;
  const surah = Number(text.slice(0, at));
  const ayah = Number(text.slice(at + 1));
  if (!isSurahNumber(surah) || !Number.isInteger(ayah) || ayah < 1) return null;
  return { surah, ayah };
}

const STEPS: { from: number; up: (c: Json) => void }[] = [
  {
    from: 1,
    up: (c) => {
      if (isObject(c.quran) && "bookmark" in c.quran && !isObject(c.quran.bookmark)) {
        c.quran.bookmark = parseVerseText(c.quran.bookmark);
      }
    },
  },
  {
    from: 2,
    up: (c) => {
      if (isObject(c.sunnah) && Array.isArray(c.sunnah.allowedHosts) && !c.sunnah.allowedHosts.includes(SUNNAH_CHECK_HOST)) {
        c.sunnah.allowedHosts.push(SUNNAH_CHECK_HOST);
      }
    },
  },
  {
    from: 3,
    up: (c) => {
      if (c.remote === undefined) c.remote = defaultRemote();
    },
  },
  {
    from: 4,
    up: (c) => {
      if (isObject(c.rail) && Array.isArray(c.rail.entries)) {
        const entries: unknown[] = c.rail.entries;
        const has = (view: string) => entries.some((e) => isObject(e) && e.view === view);
        entries.push(...railEntries().filter((e) => (e.view === "mawlid" || e.view === "pdfs") && !has(e.view)));
      }
      if (isObject(c.resources) && Array.isArray(c.resources.children)) {
        const nodes: unknown[] = c.resources.children;
        const list = nodes.find((n) => isObject(n) && n.id === RESOURCES_LIST_ID) as Json | undefined;
        if (list && list.site === undefined) list.site = resourcesSite();
        if (!nodes.some((n) => isObject(n) && n.id === MAWLID_MENU_ID)) nodes.push(mawlidMenu());
      }
    },
  },
];

/** The version of a parsed config; a file with no readable `configVersion` counts as 1. */
export function versionOf(raw: Json): number {
  const v = raw.configVersion;
  return typeof v === "number" && Number.isInteger(v) && v >= 1 ? v : 1;
}

/** Move `raw` (mutated in place) up to `target`. A version at or above `target` is left alone. */
export function migrate(raw: Json, target: number = CONFIG_VERSION): Json {
  let v = versionOf(raw);
  while (v < target) {
    STEPS.find((s) => s.from === v)?.up(raw);
    v++;
    raw.configVersion = v;
  }
  return raw;
}

const IDLE = ["none", "revamp", "relite", "btb"];

function fill(target: Json, defaults: Json): void {
  for (const [key, def] of Object.entries(defaults)) {
    const have = target[key];
    if (have === undefined) target[key] = structuredClone(def);
    else if (isObject(def) && isObject(have)) fill(have, def);
    else if (isObject(def) && !isObject(have)) target[key] = structuredClone(def);
    else if (def !== null && typeof have !== typeof def && !Array.isArray(def)) target[key] = structuredClone(def);
    else if (Array.isArray(def) && !Array.isArray(have)) target[key] = structuredClone(def);
  }
}

function validRoot(v: unknown): boolean {
  return isObject(v) && v.type === "menu" && typeof v.id === "string" && Array.isArray(v.children);
}

/** Fill defaults for missing or mistyped known keys. Unknown keys stay. */
export function normalize(raw: Json): AppConfig {
  const defaults = seedConfig() as unknown as Json;
  const { resources: _ignored, ...rest } = defaults;
  void _ignored;
  fill(raw, rest);
  if (!validRoot(raw.resources)) raw.resources = seedResources();
  const c = raw as unknown as AppConfig;
  if (!IDLE.includes(c.idle.screen)) c.idle.screen = "revamp";
  if (c.quran.textMode !== "ar" && c.quran.textMode !== "ar+tr") c.quran.textMode = "ar+tr";
  return c;
}
