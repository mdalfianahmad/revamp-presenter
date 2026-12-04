/**
 * The Qasidah view (session 17, Alfian's request of 4 December 2026): a grid of buttons, one per
 * qasidah the bundled PDF's index pages link to, then the named outline additions (`./index.ts`), each with its Arabic name (when the
 * PDF has it as text) and its transliteration, exactly as stored. A button opens the PDF slide
 * view (`view:pdf`, the bundled source) at that qasidah's first page. A menu, like a hub: no
 * "Send to screen" here.
 */
import { useConfigState } from "../config/react";
import { viewAttrs } from "../nav/attrs";
import { railEntryLabel } from "../nav/model";
import { useNav } from "../nav/NavProvider";
import { QASIDAHS, type QasidahEntry } from "./index";
import { QASIDAH_PDF } from "./source";
import { QASIDAH_STRINGS as S } from "./strings";
import "./qasidah.css";

/** What the PDF view reads to open the bundled PDF at a qasidah. */
export const qasidahParams = (q: QasidahEntry) => ({ source: QASIDAH_PDF.source, page: q.startPage, qasidah: q.id });

export function QasidahView() {
  const nav = useNav();
  const { config } = useConfigState();
  const title = railEntryLabel("qasidah", config) ?? "";
  return (
    <section className="qasidah-view" {...viewAttrs(nav.current)}>
      <div className="qasidah-view__head">
        <h1 className="qasidah-view__title">{title}</h1>
        <span className="qasidah-view__hint">{S.hint}</span>
      </div>
      <div className="qasidah-grid" role="group" aria-label={S.grid} data-qasidah-grid>
        {QASIDAHS.map((q) => (
          <button
            key={q.id}
            type="button"
            className="qasidah-tile"
            data-qasidah-id={q.id}
            data-start-page={q.startPage}
            onClick={() => nav.push({ view: "pdf", params: qasidahParams(q), label: q.transliteration })}
          >
            {q.arabic !== null && (
              <span className="qasidah-tile__ar" lang="ar" dir="rtl" data-qasidah-arabic>
                {q.arabic}
              </span>
            )}
            <span className="qasidah-tile__tr" data-qasidah-transliteration>
              {q.transliteration}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
