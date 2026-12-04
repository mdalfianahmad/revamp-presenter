/**
 * Session 20 (Alfian's request, 5 December 2026): the "Add qasidah" form on the Qasidah view. A PDF
 * (filtered by the US-016 picker filter), a name (required) and an optional Arabic name, both kept
 * exactly as typed. Add stays disabled until a file and a name are given; the check, copy and record
 * are `addQasidah` (copy first, record after).
 */
import { useState, type FormEvent } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../config/react";
import { detailFromError } from "../log/errors";
import { useLogger } from "../log/react";
import { PDF_ACCEPT } from "../pdf/limits";
import { addQasidah, hasName } from "./added";
import { QASIDAH_STRINGS as S } from "./strings";

export function AddQasidah({ onClose }: { onClose(): void }) {
  const bridge = useHostBridge();
  const store = useConfigStore();
  const logger = useLogger();
  const { readOnly } = useConfigState();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [arabic, setArabic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = file !== null && hasName(name) && !busy && !readOnly;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !file) return;
    setBusy(true);
    setError(null);
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (err) {
      // The picked file could not be read (moved, deleted, no permission): nothing was copied.
      setBusy(false);
      setError(logger.report("QASIDAH-ADD", { ...detailFromError(err), node: "qasidah" }));
      return;
    }
    const result = await addQasidah({ bridge, store, logger }, { bytes, originalName: file.name, transliteration: name, arabic });
    setBusy(false);
    if (result.ok) onClose();
    else setError(result.message);
  }

  return (
    <form className="qasidah-add" aria-label={S.addTitle} data-qasidah-add-form onSubmit={(e) => void submit(e)}>
      <h2 className="qasidah-add__title">{S.addTitle}</h2>
      <label className="qasidah-add__field">
        <span>{S.addFile}</span>
        <input
          type="file"
          accept={PDF_ACCEPT}
          aria-label={S.addFile}
          data-qasidah-add-file
          onChange={(e) => {
            setError(null);
            setFile(e.target.files?.[0] ?? null);
          }}
        />
      </label>
      <label className="qasidah-add__field">
        <span>{S.addName}</span>
        <input type="text" aria-label={S.addName} value={name} required data-qasidah-add-name onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="qasidah-add__field">
        <span>{S.addArabic}</span>
        <input type="text" aria-label={S.addArabic} value={arabic} dir="rtl" lang="ar" className="qasidah-add__ar" data-qasidah-add-arabic onChange={(e) => setArabic(e.target.value)} />
      </label>
      <div className="qasidah-add__buttons">
        <button type="submit" className="button" disabled={!ready} data-qasidah-add-submit>
          {busy ? S.adding : S.addSubmit}
        </button>
        <button type="button" className="button" data-qasidah-add-cancel onClick={onClose}>
          {S.addCancel}
        </button>
      </div>
      {error && (
        <p role="alert" className="qasidah-add__error" data-qasidah-add-error>
          {error}
        </p>
      )}
    </form>
  );
}
