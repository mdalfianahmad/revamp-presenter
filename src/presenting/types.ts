/**
 * Presenting state and the content kinds that can be live (PRD "Shared contracts": Content
 * kinds, Presenting state). Owned by area F. Pure types: no React, no bridge.
 *
 * The live payload type is the five content kinds and nothing else, so a menu, a list,
 * Settings, a banner or an error message can never be live.
 */
import type { IdleScreen, PdfSlot } from "../config/schema";
import type { BundledPdfSource } from "../qasidah/source";

export const CONTENT_KINDS = ["slides", "pdf", "text", "quran", "image"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/** Ordered image list (image URLs) and the current index, 0-based. */
export interface SlidesPayload {
  images: string[];
  index: number;
}

/**
 * A PDF slot, its page count and the current page (1-based). `pages` holds one image URL per
 * page (rendered by the PDF view at Send), so the audience shows a page without pdf.js.
 */
export interface SlotPdfPayload {
  slot: PdfSlot;
  pageCount: number;
  page: number;
  pages: string[];
}

/**
 * Session 17: a PDF bundled with the app (the Qasidah PDF) instead of a slot. `source` names it;
 * the payload holds the outline section around the page shown at Send (a 1206-page PDF is too big
 * to send whole): `firstPage` is that section's first page in the PDF (1-based), and `pageCount`,
 * `page` and `pages` count within the section, so the audience shows `pages[page - 1]` exactly as for
 * a slot. The page in the PDF is `firstPage + page - 1`.
 */
export interface BundledPdfPayload {
  source: BundledPdfSource;
  firstPage: number;
  pageCount: number;
  page: number;
  pages: string[];
}

/**
 * Session 20 (Alfian's request, 5 December 2026): a qasidah added in the app from a PDF. `added` is
 * its id (`AddedQasidahRecord.id`); the PDF is the whole qasidah and is sent whole, as a slot's.
 */
export interface AddedPdfPayload {
  added: string;
  pageCount: number;
  page: number;
  pages: string[];
}

export type PdfPayload = SlotPdfPayload | BundledPdfPayload | AddedPdfPayload;

/** Sanitised HTML (sanitised by the page view before Send), zoom percent, scroll fraction 0..1. */
export interface TextPayload {
  html: string;
  zoom: number;
  scroll: number;
}

/** One verse as stored. Strings are shown exactly as stored (PRD "Text rule"). */
export interface QuranVerse {
  surah: number;
  ayah: number;
  arabic: string;
  translation?: string;
}

/** Verse list, text mode, scale percent, current page (0-based) and the page count. */
export interface QuranPayload {
  verses: QuranVerse[];
  textMode: "ar" | "ar+tr";
  scale: number;
  page: number;
  pageCount: number;
}

/** One PNG (a screenshot) as a `data:image/png` URL. */
export interface ImagePayload {
  png: string;
}

export type LiveContent =
  | { kind: "slides"; payload: SlidesPayload; title: string }
  | { kind: "pdf"; payload: PdfPayload; title: string }
  | { kind: "text"; payload: TextPayload; title: string }
  | { kind: "quran"; payload: QuranPayload; title: string }
  | { kind: "image"; payload: ImagePayload; title: string };

export type AudienceMode = "idle" | "live" | "black";
export type KeyboardMode = "on" | "off";

/** The single source of truth for what the room sees (PRD "Presenting state"). */
export interface PresentingState {
  audience: AudienceMode;
  /** A snapshot taken at Send; null when idle. Black keeps it. */
  live: LiveContent | null;
  keyboard: KeyboardMode;
}

/**
 * What the host publishes to the audience page: the presenting state plus the idle screen
 * chosen in config (`idle.screen`), because the audience page reads no config and renders
 * only what it is given.
 */
export interface AudienceView extends PresentingState {
  idleScreen: IdleScreen;
}
