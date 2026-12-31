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
 * - 6 (US-061, US-062): the website's qasidahs, Resources' Ramadan qasidahs and the Mawlid
 *      menu's madaih, added likewise.
 * - 7 (US-062, US-064): Resources loses its Mawlid section, and its Ramadan group holds the
 *      website's intentions and the Ramadan qasidahs. The madaih sections come from `normalize`.
 */
import { isSurahNumber, type AppConfig, type VerseRef } from "./schema";
import {
  CONFIG_VERSION, MADAIH_ID, MAWLID_MENU_ID, QASIDAH_LIST_ID, RAMADAN_GROUP_ID, RAMADAN_INTENTIONS_ID, RAMADAN_LIST_ID, RESOURCES_LIST_ID, SEASONS_SECTION_ID, SUNNAH_CHECK_HOST,
  madaihPage, mawlidMenu, qasidahSiteList, railEntries, ramadanIntentionsList, ramadanQasidahList, resourcesSite, seedConfig, seedResources,
} from "./seed";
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

/** The node `id` at or below `node` in a parsed file, whose shape is not checked yet. */
function rawNode(node: unknown, id: string): Json | undefined {
  if (!isObject(node)) return undefined;
  if (node.id === id) return node;
  if (!Array.isArray(node.children)) return undefined;
  for (const child of node.children) {
    const hit = rawNode(child, id);
    if (hit) return hit;
  }
  return undefined;
}

/** The node that directly holds the node `id`, at or below `node`. */
function rawParent(node: unknown, id: string): { children: unknown[] } | undefined {
  if (!isObject(node) || !Array.isArray(node.children)) return undefined;
  if (node.children.some((n) => isObject(n) && n.id === id)) return node as { children: unknown[] };
  for (const child of node.children) {
    const hit = rawParent(child, id);
    if (hit) return hit;
  }
  return undefined;
}

/** Take the node `id` out of the tree; undefined when it is not there. */
function takeNode(root: unknown, id: string): unknown {
  const parent = rawParent(root, id);
  if (!parent) return undefined;
  return parent.children.splice(parent.children.findIndex((n) => isObject(n) && n.id === id), 1)[0];
}

/** The section of Resources that versions up to 6 had. */
const OLD_MAWLID_SECTION_ID = "res-mawlid";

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
  {
    from: 5,
    up: (c) => {
      const root = c.resources;
      if (!isObject(root) || !Array.isArray(root.children)) return;
      if (!rawNode(root, QASIDAH_LIST_ID)) root.children.push(qasidahSiteList());
      const mawlid = rawNode(root, MAWLID_MENU_ID)?.children;
      const madaih = madaihPage();
      if (Array.isArray(mawlid) && !rawNode(root, MADAIH_ID) && !mawlid.some((n) => isObject(n) && n.url === madaih.url)) mawlid.push(madaih);
      const list = rawNode(root, RESOURCES_LIST_ID);
      if (!list || rawNode(root, RAMADAN_LIST_ID)) return;
      // In its section after the Ramaḍān group; a file without them has it at the end of what there is.
      const section = rawNode(list, SEASONS_SECTION_ID);
      const home = [section, list].find((n) => Array.isArray(n?.children))?.children as unknown[] | undefined;
      if (!home) return;
      const after = home.findIndex((n) => isObject(n) && n.id === RAMADAN_GROUP_ID);
      home.splice(after === -1 ? home.length : after + 1, 0, ramadanQasidahList());
    },
  },
  {
    from: 6,
    up: (c) => {
      const list = rawNode(c.resources, RESOURCES_LIST_ID);
      if (!list) return;
      takeNode(list, OLD_MAWLID_SECTION_ID);
      if (isObject(list.site) && Array.isArray(list.site.sections)) {
        list.site.sections = list.site.sections.filter((s: unknown) => !(isObject(s) && s.id === OLD_MAWLID_SECTION_ID));
      }
      const ramadan = rawNode(list, RAMADAN_GROUP_ID);
      if (!ramadan || !Array.isArray(ramadan.children)) return;
      const qasidahs = takeNode(list, RAMADAN_LIST_ID);
      if (!rawNode(list, RAMADAN_INTENTIONS_ID)) ramadan.children.push(ramadanIntentionsList());
      if (qasidahs) ramadan.children.push(qasidahs);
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
