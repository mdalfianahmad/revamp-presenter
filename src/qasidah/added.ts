/**
 * Qasidahs added in the app from a PDF (session 20, Alfian's request of 5 December 2026: "allow me
 * to add qasidahs through uploading a pdf"). One PDF is one qasidah: it opens at page 1 and its last
 * page ends it. The record lives in config (`qasidah.added`, in the order added); the copy lives in
 * the app-data PDF store, made with the US-016 machinery (copy first, record after). Names are
 * stored and shown exactly as typed (PRD "Text rule").
 */
import type { AddedQasidahRecord, AppConfig } from "../config/schema";
import type { ConfigStore } from "../config/store";
import { detailFromError, type ErrorCode } from "../log/errors";
import type { Logger } from "../log/report";
import type { HostBridge } from "../platform/bridge";
import { readablePdf } from "../pdf/readable";

/** The id of an added qasidah: its stored file name with this prefix (never a bundled id, which has no ":"). */
export const ADDED_ID_PREFIX = "added:";

const isStr = (v: unknown): v is string => typeof v === "string";

/** True for a stored record the app can list (a damaged one is skipped, not repaired). */
function wellFormed(r: unknown): r is AddedQasidahRecord {
  if (typeof r !== "object" || r === null) return false;
  const x = r as Record<string, unknown>;
  return isStr(x.id) && x.id.startsWith(ADDED_ID_PREFIX) && isStr(x.file) && isStr(x.transliteration) && /\S/.test(x.transliteration) &&
    (x.arabic === null || isStr(x.arabic)) && isStr(x.originalName) && isStr(x.added);
}

/** The added qasidahs, in the order added. */
export function addedQasidahs(config: AppConfig): AddedQasidahRecord[] {
  const list = (config.qasidah as { added?: unknown } | undefined)?.added;
  return Array.isArray(list) ? list.filter(wellFormed) : [];
}

export function findAdded(config: AppConfig, id: string): AddedQasidahRecord | undefined {
  return addedQasidahs(config).find((r) => r.id === id);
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
export async function addQasidah(deps: { bridge: HostBridge; store: ConfigStore; logger: Logger }, req: AddRequest): Promise<AddResult> {
  const { bridge, store, logger } = deps;
  if (!hasName(req.transliteration)) return { ok: false, message: "" };
  if (!(await readablePdf(req.bytes))) return { ok: false, message: logger.report("PDF-INVALID", { node: "qasidah", bytes: req.bytes.length }) };
  let saved;
  try {
    saved = await bridge.qasidahPdfAdd(req.bytes);
  } catch (e) {
    const code: ErrorCode = String(e).includes("PDF-INVALID") ? "PDF-INVALID" : "QASIDAH-ADD";
    return { ok: false, message: logger.report(code, { ...detailFromError(e), node: "qasidah" }) };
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
    const list = Array.isArray(c.qasidah?.added) ? c.qasidah.added : [];
    c.qasidah = { ...c.qasidah, added: [...list, record] };
  });
  if (!result.ok && result.code === "CONFIG-NEWER") {
    // Settings are read-only: nothing was recorded, so the copy is not kept either.
    await bridge.qasidahPdfRemove(saved.file).catch(() => undefined);
    return { ok: false, message: result.message };
  }
  return { ok: true, record };
}

/** Remove the record first, then the copy; a copy that cannot be deleted is logged (the qasidah is gone). */
export async function removeQasidah(deps: { bridge: HostBridge; store: ConfigStore; logger: Logger }, record: AddedQasidahRecord): Promise<string | null> {
  const { bridge, store, logger } = deps;
  const result = await store.update((c) => {
    const list = Array.isArray(c.qasidah?.added) ? c.qasidah.added : [];
    c.qasidah = { ...c.qasidah, added: list.filter((r) => !(typeof r === "object" && r !== null && r.id === record.id)) };
  });
  if (!result.ok) return logger.report("QASIDAH-REMOVE", { node: record.id });
  try {
    await bridge.qasidahPdfRemove(record.file);
  } catch (e) {
    logger.report("QASIDAH-REMOVE", { ...detailFromError(e), node: record.id });
  }
  return null;
}
