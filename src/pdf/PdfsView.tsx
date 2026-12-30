/**
 * The PDFs page (US-059, Alfian's request of 30 December 2026): choose a PDF sent at the last minute;
 * it is copied and opened at once in the PDF slide view, ready for Send. Earlier ones are listed below
 * until removed. The copy, record and removal are the added qasidahs' own (`src/qasidah/added.ts`).
 */
import { useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../config/react";
import type { AddedQasidahRecord } from "../config/schema";
import { detailFromError } from "../log/errors";
import { useLogger } from "../log/react";
import { viewAttrs } from "../nav/attrs";
import { railEntryLabel } from "../nav/model";
import { useNav } from "../nav/NavProvider";
import { addedIn, addQasidah, hasName, removeQasidah } from "../qasidah/added";
import { fillMessage } from "../slides/strings";
import { choosePdf } from "./choose";
import { formatPicked } from "./slots";
import { PDF_STRINGS } from "./strings";
import "./pdfs.css";

const S = PDF_STRINGS.uploads;

/** The title a PDF is shown under: its file name without ".pdf". */
function titleOf(fileName: string): string {
  const title = fileName.replace(/\.pdf$/i, "");
  return hasName(title) ? title : fileName;
}

export function PdfsView() {
  const nav = useNav();
  const bridge = useHostBridge();
  const store = useConfigStore();
  const logger = useLogger();
  const { config, readOnly } = useConfigState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const records = addedIn(config, "pdf").reverse();
  const deps = { bridge, store, logger };

  const open = (r: AddedQasidahRecord) => nav.push({ view: "pdf", params: { added: r.id }, label: r.transliteration });

  async function add(file: File) {
    setBusy(true);
    setError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await addQasidah(deps, { bytes, originalName: file.name, transliteration: titleOf(file.name), arabic: "" }, "pdf");
      if (result.ok) open(result.record);
      else setError(result.message);
    } catch (e) {
      // The chosen file could not be read (moved, deleted, no permission): nothing was copied.
      setError(logger.report("UPLOAD-ADD", { ...detailFromError(e), node: "pdf" }));
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: AddedQasidahRecord) {
    setConfirming(null);
    setError(await removeQasidah(deps, r, "pdf"));
  }

  return (
    <section className="pdfs-view" {...viewAttrs(nav.current)} data-pdfs-view>
      <div className="pdfs-view__head">
        <h1 className="pdfs-view__title">{railEntryLabel("pdfs", config) ?? ""}</h1>
        <span className="pdfs-view__hint">{S.hint}</span>
      </div>
      <button type="button" className="pdfs-view__choose" disabled={busy || readOnly} data-pdfs-choose onClick={() => choosePdf("pdfs", (file) => void add(file))}>
        {busy ? S.adding : S.choose}
      </button>
      {error && (
        <p role="alert" className="pdfs-view__error" data-pdfs-error>
          {error}
        </p>
      )}
      {records.length > 0 && <h2 className="pdfs-view__earlier">{S.earlier}</h2>}
      <ul className="pdfs-view__list">
        {records.map((r) => (
          <li key={r.id} className="pdfs-row">
            <button type="button" className="pdfs-row__open" data-pdfs-open={r.id} onClick={() => open(r)}>
              <span className="pdfs-row__name">{r.transliteration}</span>
              <span className="pdfs-row__date">{formatPicked(r.added)}</span>
            </button>
            {confirming === r.id ? (
              <div role="alertdialog" aria-label={S.remove} className="pdfs-row__confirm">
                <span>{fillMessage(S.removeConfirm, { name: r.transliteration })}</span>
                <button type="button" className="button" data-pdfs-remove-yes onClick={() => void remove(r)}>
                  {S.remove}
                </button>
                <button type="button" className="button" data-pdfs-remove-no onClick={() => setConfirming(null)}>
                  {S.keep}
                </button>
              </div>
            ) : (
              <button type="button" className="button" aria-label={`${S.remove} ${r.transliteration}`} disabled={readOnly} data-pdfs-remove={r.id} onClick={() => setConfirming(r.id)}>
                {S.remove}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
