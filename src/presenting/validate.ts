/**
 * Shape checks for presenting state crossing a boundary (bridge, Send). They check types only
 * and never change a string (PRD "Text rule"). Anything that is not one of the five content
 * kinds with a well-formed payload is refused, so no other screen can become live.
 */
import type { IdleScreen } from "../config/schema";
import { QASIDAH_PDF } from "../qasidah/source";
import { CONTENT_KINDS, type AudienceView, type LiveContent, type PresentingState } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);

/**
 * Session 11: a slides payload may carry `sources`, what the audience draws for each image: the
 * host's cached copy as a `data:image/...` URL, or the image's own address. Same length as
 * `images`; anything else refuses the whole payload.
 */
const validSlideSources = (s: unknown, images: string[]): boolean =>
  s === undefined || (isStrList(s) && s.length === images.length && s.every((v, i) => v === images[i] || v.startsWith("data:image/")));

const PDF_SLOTS = ["remind", "btb-zikir", "btb-dua", "hadrah-basaudan"];
/** Session 17: the bundled PDFs a `pdf` payload may name instead of a slot. */
const BUNDLED_PDF_SOURCES: string[] = [QASIDAH_PDF.source];

/**
 * Session 20: the id of a qasidah added in the app, exactly as the store makes it: `added:` and the
 * copy's name `qasidah-<n>` (`n` decimal, at most 12 digits, as `is_added_file_name` in
 * `src-tauri/core/src/pdf_store.rs`). Anything else is refused.
 */
const ADDED_ID = /^added:qasidah-[0-9]{1,12}$/;

/**
 * A pdf payload names exactly one of: a slot, or a bundled source with the first page of the range it
 * holds, or (session 20) a qasidah added in the app by its id.
 */
const validPdfOrigin = (p: Obj): boolean =>
  p.added !== undefined
    ? p.slot === undefined && p.source === undefined && p.firstPage === undefined && isStr(p.added) && ADDED_ID.test(p.added)
    : p.source === undefined
      ? isStr(p.slot) && PDF_SLOTS.includes(p.slot)
      : p.slot === undefined && isStr(p.source) && BUNDLED_PDF_SOURCES.includes(p.source) && isInt(p.firstPage) && p.firstPage >= 1;
const IDLE_SCREENS: IdleScreen[] = ["none", "revamp", "relite", "btb"];

function validPayload(kind: unknown, p: unknown): boolean {
  if (!isObj(p)) return false;
  switch (kind) {
    case "slides":
      return (
        isStrList(p.images) && p.images.length > 0 && isInt(p.index) && p.index >= 0 && p.index < p.images.length &&
        validSlideSources(p.sources, p.images)
      );
    case "pdf":
      return (
        validPdfOrigin(p) && isInt(p.pageCount) && p.pageCount > 0 && isInt(p.page) &&
        p.page >= 1 && p.page <= p.pageCount && isStrList(p.pages) && p.pages.length === p.pageCount
      );
    case "text":
      return isStr(p.html) && isNum(p.zoom) && isNum(p.scroll) && p.scroll >= 0 && p.scroll <= 1;
    case "quran":
      return (
        Array.isArray(p.verses) &&
        p.verses.every((v) => isObj(v) && isInt(v.surah) && isInt(v.ayah) && isStr(v.arabic) && (v.translation === undefined || isStr(v.translation))) &&
        (p.textMode === "ar" || p.textMode === "ar+tr") && isNum(p.scale) && isInt(p.pageCount) && p.pageCount > 0 &&
        isInt(p.page) && p.page >= 0 && p.page < p.pageCount
      );
    case "image":
      return isStr(p.png) && p.png.startsWith("data:image/png");
    default:
      return false;
  }
}

/** True only for one of the five content kinds with a well-formed payload and a title. */
export function isLiveContent(v: unknown): v is LiveContent {
  return (
    isObj(v) && isStr(v.kind) && (CONTENT_KINDS as readonly string[]).includes(v.kind) && isStr(v.title) &&
    validPayload(v.kind, v.payload)
  );
}

export function isPresentingState(v: unknown): v is PresentingState {
  if (!isObj(v)) return false;
  if (v.keyboard !== "on" && v.keyboard !== "off") return false;
  if (v.audience === "idle") return v.live === null;
  if (v.audience === "live" || v.audience === "black") return isLiveContent(v.live);
  return false;
}

/**
 * The audience view in a published value, or null when it is not one. An older value without
 * `idleScreen` gets `fallbackIdle`.
 */
export function parseAudienceView(v: unknown, fallbackIdle: IdleScreen): AudienceView | null {
  if (!isPresentingState(v)) return null;
  const idle = (v as unknown as Obj).idleScreen;
  const idleScreen = IDLE_SCREENS.includes(idle as IdleScreen) ? (idle as IdleScreen) : fallbackIdle;
  return { audience: v.audience, live: v.live, keyboard: v.keyboard, idleScreen };
}
