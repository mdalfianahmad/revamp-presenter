/**
 * Settings card "Your slide PDFs" (US-016). One row per slot: its name, the picked file's
 * original name and date or "[choose .pdf]", and "Choose…". A picked file is checked first
 * (PDF header and pdf.js can open it, AC3), then copied through the bridge, and the slot is
 * recorded in config only once the copy is complete (AC2). Picking never touches presenting
 * state: what is live stays as sent (AC4).
 */
import { useState } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../../../config/react";
import type { PdfSlot } from "../../../config/schema";
import { detailFromError } from "../../../log/errors";
import { useLogger } from "../../../log/react";
import { PDF_ACCEPT } from "../../../pdf/limits";
import { openPdf } from "../../../pdf/pdfjs";
import { formatPicked, PDF_SLOTS, slotLabel } from "../../../pdf/slots";
import { PDF_STRINGS as S } from "../../../pdf/strings";
import { fillMessage } from "../../../slides/strings";
import "./pdf-card.css";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

async function readablePdf(bytes: Uint8Array): Promise<boolean> {
  if (!PDF_MAGIC.every((b, i) => bytes[i] === b)) return false;
  try {
    const doc = await openPdf(bytes);
    const ok = doc.pageCount > 0;
    doc.destroy();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Open the OS file dialog filtered to PDFs. The `<input type="file">` is made for this one pick
 * and put outside the Settings view, so it is never a hidden control inside Settings
 * (US-040-AC7 checks that every Settings control can be reached).
 */
function choosePdf(slot: PdfSlot, onFile: (file: File) => void) {
  document.querySelectorAll("input[data-pdf-picker]").forEach((old) => old.remove());
  const input = document.createElement("input");
  input.type = "file";
  input.accept = PDF_ACCEPT;
  input.hidden = true;
  input.setAttribute("data-pdf-picker", slot);
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.remove();
    if (file) onFile(file);
  });
  input.addEventListener("cancel", () => input.remove());
  document.body.appendChild(input);
  input.click();
}

function SlotRow({ slot, onError }: { slot: PdfSlot; onError(slot: PdfSlot, message: string | null): void }) {
  const bridge = useHostBridge();
  const store = useConfigStore();
  const logger = useLogger();
  const { config, readOnly } = useConfigState();
  const [busy, setBusy] = useState(false);
  const record = config.pdf.slots[slot];
  const label = slotLabel(config.resources, slot);

  async function picked(file: File) {
    onError(slot, null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!(await readablePdf(bytes))) {
      onError(slot, logger.report("PDF-INVALID", { node: slot, bytes: bytes.length }));
      return;
    }
    let saved;
    try {
      saved = await bridge.pdfSave(slot, bytes, record?.file ?? null);
    } catch (e) {
      const code = String(e).includes("PDF-INVALID") ? "PDF-INVALID" : "PDF-SAVE";
      onError(slot, logger.report(code, { ...detailFromError(e), node: slot }));
      return;
    }
    await store.update((c) => {
      c.pdf.slots[slot] = { file: saved.file, originalName: file.name, picked: saved.picked };
    });
  }

  return (
    <div className="pdf-card__row" data-pdf-slot={slot}>
      <span className="pdf-card__text">
        <span data-pdf-slot-label>{label}</span>
        <span className="pdf-card__file" data-pdf-slot-file>
          {record ? fillMessage(S.file, { name: record.originalName, date: formatPicked(record.picked) }) : S.empty}
        </span>
      </span>
      <button type="button" className="pdf-card__choose" aria-label={`${S.choose} ${label}`} disabled={readOnly || busy} onClick={() =>
          choosePdf(slot, (file) => {
            setBusy(true);
            void picked(file).finally(() => setBusy(false));
          })
        }>
        {S.choose}
      </button>
    </div>
  );
}

export function PdfCard() {
  const [error, setError] = useState<{ slot: PdfSlot; message: string } | null>(null);
  return (
    <div className="card pdf-card" data-card="pdf">
      <h2>{S.cardTitle}</h2>
      {PDF_SLOTS.map((slot) => (
        <SlotRow
          key={slot}
          slot={slot}
          onError={(s, message) => setError((prev) => (message ? { slot: s, message } : prev?.slot === s ? null : prev))}
        />
      ))}
      {error && (
        <p role="alert" className="pdf-card__error">
          {error.message}
        </p>
      )}
    </div>
  );
}
