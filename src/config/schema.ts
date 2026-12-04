/**
 * Config types (PRD "Shared contracts": Resource tree, Config file).
 * Unknown keys are legal everywhere and survive a save (US-002-AC7), hence the index signatures.
 */

export type Programme = "revamp" | "relite" | "btb";
export type IdleScreen = "none" | "revamp" | "relite" | "btb";
export type PdfSlot = "remind" | "btb-zikir" | "btb-dua";

export interface NodeBase {
  id: string;
  label: string;
  [extra: string]: unknown;
}

export interface MenuNode extends NodeBase {
  type: "menu";
  programme?: Programme;
  /** `hub` (tiles) or `list` (numbered itinerary). A menu with no layout is a hub. */
  layout?: "hub" | "list";
  children: ResourceNode[];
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

/** A rail entry added by session 17: the view it opens and its label. */
export interface RailEntry {
  view: "resources" | "qasidah";
  label: string;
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
  pdf: { slots: Partial<Record<PdfSlot, PdfSlotRecord>>; [k: string]: unknown };
  sunnah: { url: string; hideSelectors: string[]; allowedHosts: string[]; [k: string]: unknown };
  /** Session 17: the revamp.sg resources page, embedded like `sunnah` (Alfian, 4 December 2026). */
  resourcesSite: { url: string; hideSelectors: string[]; allowedHosts: string[]; [k: string]: unknown };
  /** Session 17: rail entries below Sunnah, in order, with their labels. Unknown views are not shown. */
  rail: { entries: RailEntry[]; [k: string]: unknown };
  updates: { checkOnStart: boolean; [k: string]: unknown };
  [extra: string]: unknown;
}
