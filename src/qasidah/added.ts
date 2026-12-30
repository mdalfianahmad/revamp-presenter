/**
 * Qasidahs added in the app from a PDF (session 20, Alfian's request of 5 December 2026: "allow me
 * to add qasidahs through uploading a pdf"). One PDF is one qasidah: it opens at page 1 and its last
 * page ends it. The record lives in config (`qasidah.added`, in the order added); the copy lives in
 * the app-data PDF store, made with the US-016 machinery (copy first, record after). Names are
 * stored and shown exactly as typed (PRD "Text rule").
 *
 * US-059: PDFs uploaded on the PDFs page are the same record in the same store, in their own list
 * (`pdf.added`). A file name is never given twice across the two lists, so an id names one PDF.
 */
import type { AddedQasidahRecord, AppConfig } from "../config/schema";
import type { ConfigStore } from "../config/store";
import { detailFromError, type ErrorCode } from "../log/errors";
import type { Logger } from "../log/report";
import type { HostBridge } from "../platform/bridge";
import { readablePdf } from "../pdf/readable";

/** The id of an added qasidah: its stored file name with this prefix (never a bundled id, which has no ":"). */
export const ADDED_ID_PREFIX = "added:";

/** Which list a PDF added in the app is in. */
export type AddedList = "qasidah" | "pdf";
const LISTS: readonly AddedList[] = ["qasidah", "pdf"];

const CODES: Record<AddedList, { add: ErrorCode; remove: ErrorCode; open: ErrorCode }> = {
  qasidah: { add: "QASIDAH-ADD", remove: "QASIDAH-REMOVE", open: "QASIDAH-FILE" },
  pdf: { add: "UPLOAD-ADD", remove: "UPLOAD-REMOVE", open: "UPLOAD-FILE" },
};

const stored = (config: AppConfig, list: AddedList): unknown => (config[list] as { added?: unknown } | undefined)?.added;

/** Put `added` in place as the stored list (damaged entries included, hence the cast). */
function setStored(config: AppConfig, list: AddedList, added: unknown[]): void {
  (config as Record<AddedList, unknown>)[list] = { ...config[list], added };
}

const isStr = (v: unknown): v is string => typeof v === "string";

/** True for a stored record the app can list (a damaged one is skipped, not repaired). */
function wellFormed(r: unknown): r is AddedQasidahRecord {
  if (typeof r !== "object" || r === null) return false;
  const x = r as Record<string, unknown>;
  return isStr(x.id) && x.id.startsWith(ADDED_ID_PREFIX) && isStr(x.file) && isStr(x.transliteration) && /\S/.test(x.transliteration) &&
    (x.arabic === null || isStr(x.arabic)) && isStr(x.originalName) && isStr(x.added);
}

/** The PDFs of a list, in the order added. */
export function addedIn(config: AppConfig, list: AddedList): AddedQasidahRecord[] {
  const records = stored(config, list);
  return Array.isArray(records) ? records.filter(wellFormed) : [];
}

/** The added qasidahs, in the order added. */
export const addedQasidahs = (config: AppConfig): AddedQasidahRecord[] => addedIn(config, "qasidah");

/** The record `id` in either list, with the code its view shows when its PDF cannot be opened. */
export function findAdded(config: AppConfig, id: string): { record: AddedQasidahRecord; openCode: ErrorCode } | undefined {
  for (const list of LISTS) {
    const record = addedIn(config, list).find((r) => r.id === id);
    if (record) return { record, openCode: CODES[list].open };
  }
  return undefined;
}

/** A name is required: at least one character that is not a space. The name is not changed. */
export const hasName = (name: string): boolean => /\S/.test(name);

export interface AddRequest {
  bytes: Uint8Array;
  originalName: string;
  transliteration: string;
  /** As typed; an Arabic name with no letters (empty or spaces) is stored as none. */
  arabic: string;
}

export type AddResult = { ok: true; record: AddedQasidahRecord } | { ok: false; message: string };

/**
 * Check, copy, then record. A refusal or failure leaves no record (and the store leaves no file).
 */
export async function addQasidah(deps: { bridge: HostBridge; store: ConfigStore; logger: Logger }, req: AddRequest, into: AddedList = "qasidah"): Promise<AddResult> {
  const { bridge, store, logger } = deps;
  if (!hasName(req.transliteration)) return { ok: false, message: "" };
  if (!(await readablePdf(req.bytes))) return { ok: false, message: logger.report("PDF-INVALID", { node: into, bytes: req.bytes.length }) };
  let saved;
  try {
    // Every file a stored record names, even a damaged record or one whose file is missing.
    const config = store.getState().config;
    const all = LISTS.map((l) => stored(config, l)).flatMap((l): unknown[] => (Array.isArray(l) ? l : []));
    const taken = all.flatMap((r) => (typeof r === "object" && r !== null && isStr((r as { file?: unknown }).file) ? [(r as { file: string }).file] : []));
    saved = await bridge.qasidahPdfAdd(req.bytes, taken);
  } catch (e) {
    const code: ErrorCode = String(e).includes("PDF-INVALID") ? "PDF-INVALID" : CODES[into].add;
    return { ok: false, message: logger.report(code, { ...detailFromError(e), node: into }) };
  }
  const record: AddedQasidahRecord = {
    id: `${ADDED_ID_PREFIX}${saved.file.replace(/\.pdf$/, "")}`,
    file: saved.file,
    transliteration: req.transliteration,
    arabic: hasName(req.arabic) ? req.arabic : null,
    originalName: req.originalName,
    added: saved.picked,
  };
  const result = await store.update((c) => {
    const list = stored(c, into);
    setStored(c, into, [...(Array.isArray(list) ? list : []), record]);
  });
  if (!result.ok) {
    // Nothing was recorded (read-only settings, or the save failed), so the copy is not kept either.
    // The store shows a change at once, so a failed save's record is taken back out first.
    if (result.code !== "CONFIG-NEWER") await store.update((c) => setStored(c, into, withoutId(stored(c, into), record.id)));
    try {
      await bridge.qasidahPdfRemove(saved.file);
    } catch (e) {
      logger.report(CODES[into].add, { ...detailFromError(e), node: into });
    }
    return { ok: false, message: result.code === "CONFIG-NEWER" ? result.message : logger.report(CODES[into].add, { cause: result.code, node: into }) };
  }
  return { ok: true, record };
}

/** The stored list without the record `id` (a damaged entry is kept as it is). */
const withoutId = (list: unknown, id: string): unknown[] =>
  (Array.isArray(list) ? list : []).filter((r) => !(typeof r === "object" && r !== null && (r as { id?: unknown }).id === id));

/**
 * Remove the record first, then the copy; a copy that cannot be deleted is logged (the qasidah is gone).
 * A record that cannot be saved keeps the copy, and the record is put back where it was (the store
 * shows a change at once and has no undo of its own).
 */
export async function removeQasidah(deps: { bridge: HostBridge; store: ConfigStore; logger: Logger }, record: AddedQasidahRecord, from: AddedList = "qasidah"): Promise<string | null> {
  const { bridge, store, logger } = deps;
  const before = stored(store.getState().config, from);
  const isRecord = (r: unknown) => typeof r === "object" && r !== null && (r as { id?: unknown }).id === record.id;
  const at = Array.isArray(before) ? before.findIndex(isRecord) : -1;
  const result = await store.update((c) => {
    setStored(c, from, withoutId(stored(c, from), record.id));
  });
  if (!result.ok) {
    if (result.code !== "CONFIG-NEWER" && at >= 0) {
      await store.update((c) => {
        const now = stored(c, from);
        const list: unknown[] = Array.isArray(now) ? [...now] : [];
        if (!list.some(isRecord)) list.splice(Math.min(at, list.length), 0, (before as unknown[])[at]);
        setStored(c, from, list);
      });
    }
    return logger.report(CODES[from].remove, { cause: result.code, node: record.id });
  }
  try {
    await bridge.qasidahPdfRemove(record.file);
  } catch (e) {
    logger.report(CODES[from].remove, { ...detailFromError(e), node: record.id });
  }
  return null;
}
