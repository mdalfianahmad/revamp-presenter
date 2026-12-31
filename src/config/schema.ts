/**
 * Config types (PRD "Shared contracts": Resource tree, Config file).
 * Unknown keys are legal everywhere and survive a save (US-002-AC7), hence the index signatures.
 */

export type Programme = "revamp" | "relite" | "btb";
export type IdleScreen = "none" | "revamp" | "relite" | "btb";
export type PdfSlot = "remind" | "btb-zikir" | "btb-dua" | "hadrah-basaudan";

export interface NodeBase {
  id: string;
  label: string;
  [extra: string]: unknown;
}

export interface MenuNode extends NodeBase {
  type: "menu";
  programme?: Programme;
  /**
   * `hub` (tiles) or `list` (numbered itinerary). A menu with no layout is a hub. Session 19: a menu
   * inside a list is shown in that list as a heading over its own items (the Resources sections).
   */
  layout?: "hub" | "list";
  children: ResourceNode[];
  /** US-060, US-061: the website page this list follows. A list inside another may follow its own page. */
  site?: ResourceSite;
}

/** US-060: which part of a website's library page a list follows. */
export interface ResourceSite {
  url: string;
  /**
   * How the page is laid out (`src/resources/parse.ts`): `library` (the default), the Resources page
   * with its categories, `links` (US-061), a page whose text is a list of links, or `headings`
   * (US-062), a page of links under headings, whose categories are the headings as written.
   */
  format?: "library" | "links" | "headings";
  /** Start of the ids given to pages found on the site; different for each list. Default `res`. */
  idPrefix?: string;
  /** The page's categories to read, each with the id of the section menu that shows it. */
  sections: { category: string; id: string }[];
  /** Page addresses never added. */
  exclude: string[];
  /**
   * The site's pages at the last read: label by address. It tells a change made on the site from one
   * made in Settings. Kept here so "Restore default list" clears it with the list it describes.
   */
  known?: Record<string, string>;
}

export interface PageNode extends NodeBase {
  type: "page";
  url: string;
  render?: "auto" | "slides" | "text";
}

export interface QuranNode extends NodeBase {
  type: "quran";
  mode: "surah" | "juz";
  surah?: number;
}

export interface PdfNode extends NodeBase {
  type: "pdf";
  slot: PdfSlot;
}

/** A node whose `type` this version does not know (US-008-AC5). */
export interface UnknownNode extends NodeBase {
  type: string;
}

export type KnownNode = MenuNode | PageNode | QuranNode | PdfNode;
export type ResourceNode = KnownNode | UnknownNode;

const KNOWN_TYPES = ["menu", "page", "quran", "pdf"];

export function isKnownNode(node: ResourceNode): node is KnownNode {
  return KNOWN_TYPES.includes(node.type);
}

export function isMenu(node: ResourceNode): node is MenuNode {
  return node.type === "menu" && Array.isArray((node as MenuNode).children);
}

export interface PdfSlotRecord {
  file: string;
  originalName: string;
  picked: string;
}

/** Surah numbers (PRD "Verse reference"): the one place this limit is written. */
export const SURAH_MIN = 1;
export const SURAH_MAX = 114;

export function isSurahNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= SURAH_MIN && v <= SURAH_MAX;
}

export interface VerseRef {
  surah: number;
  ayah: number;
}

/** A rail entry below Sunnah: the view it opens and its label. */
export interface RailEntry {
  view: "resources" | "qasidah" | "mawlid" | "pdfs";
  label: string;
}

/**
 * Session 20 (Alfian's request, 5 December 2026): a qasidah added in the app from a PDF. Its copy is
 * `file` in the app-data PDF store (`qasidah-<n>.pdf`); names exactly as typed (PRD "Text rule").
 */
export interface AddedQasidahRecord {
  id: string;
  file: string;
  transliteration: string;
  arabic: string | null;
  originalName: string;
  /** When the copy completed, ISO 8601 (the native side's clock, as `pdf.slots[].picked`). */
  added: string;
}

export interface AppConfig {
  configVersion: number;
  resources: MenuNode;
  display: { target: string; fallbackWindow: boolean; [k: string]: unknown };
  idle: { screen: IdleScreen; [k: string]: unknown };
  text: { defaultZoom: number; [k: string]: unknown };
  quran: {
    textMode: "ar" | "ar+tr";
    lastJuz: number;
    bookmark: VerseRef | null;
    /** Last surah opened in the Quran view; written by the Quran session. Absent means 1. */
    lastSurah?: number;
    [k: string]: unknown;
  };
  /** `added` (US-059): PDFs uploaded on the PDFs page, in the order added. Same record and store as `qasidah.added`. */
  pdf: { slots: Partial<Record<PdfSlot, PdfSlotRecord>>; added: AddedQasidahRecord[]; [k: string]: unknown };
  sunnah: { url: string; hideSelectors: string[]; allowedHosts: string[]; [k: string]: unknown };
  /** Session 17: rail entries below Sunnah, in order, with their labels. Unknown views are not shown. */
  rail: { entries: RailEntry[]; [k: string]: unknown };
  updates: { checkOnStart: boolean; [k: string]: unknown };
  /** Session 20: qasidahs added in the app, in the order added (after the bundled ones in the grid). */
  qasidah: { added: AddedQasidahRecord[]; [k: string]: unknown };
  /**
   * Session 24: sections of slides pages, by page address (US-058: or `pdf:<slot>` for a slot's PDF): each a label and the slide (1-based)
   * it starts at. Read through `sectionsFor` (`src/slides/sections.ts`), which drops unusable entries.
   */
  slides: { sections: Record<string, SlideSectionRecord[]>; [k: string]: unknown };
  /**
   * Session 28: tablet displays (PRD "Shared contracts", Tablet displays). Rules and defaults:
   * `src/settings/cards/tablets/rules.ts`. Added to older files by the version 3 to 4 step.
   */
  remote: { enabled: boolean; port: number; name: string; [k: string]: unknown };
  [extra: string]: unknown;
}

/** One stored section of a slides page: its label and the slide (1-based) it starts at. */
export interface SlideSectionRecord {
  label: string;
  slide: number;
}
