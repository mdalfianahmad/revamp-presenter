/**
 * The Qasidah view (session 17, Alfian's request of 4 December 2026): a grid of buttons, one per
 * qasidah the bundled PDF's index pages link to, then the named outline additions (`./index.ts`), each with its Arabic name (when the
 * PDF has it as text) and its transliteration, exactly as stored. A button opens the PDF slide
 * view (`view:pdf`, the bundled source) at that qasidah's first page. A menu, like a hub: no
 * "Send to screen" here.
 *
 * Session 20 (Alfian's requests of 5 December 2026): a search field with the header filters the grid
 * live (`./search.ts`: a derived key for matching, never shown); "Add qasidah" adds one from a PDF
 * (`./AddQasidah.tsx`). Added qasidahs follow the bundled ones in the order added, tagged, each with
 * Remove (asked once, as the app's other destructive actions) and opening their own PDF at page 1.
 *
 * US-061: between the two come the website's qasidahs the bundled PDF lacks (config list
 * `QASIDAH_LIST_ID`), tagged; each opens its page, as slides or as text. Opening the view reads the site.
 */
import { useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../config/react";
import { isMenu, type AddedQasidahRecord, type AppConfig, type PageNode } from "../config/schema";
import { QASIDAH_LIST_ID } from "../config/seed";
import { useLogger } from "../log/react";
import { viewAttrs } from "../nav/attrs";
import { findNode, railEntryLabel } from "../nav/model";
import { useNav } from "../nav/NavProvider";
import { useWebsiteLists } from "../resources/react";
import { fillMessage } from "../slides/strings";
import { AddQasidah } from "./AddQasidah";
import { addedQasidahs, removeQasidah } from "./added";
import { QASIDAHS, type QasidahEntry } from "./index";
import { matchesQuery } from "./search";
import { QASIDAH_PDF } from "./source";
import { QASIDAH_STRINGS as S } from "./strings";
import "./qasidah.css";

/** What the PDF view reads to open the bundled PDF at a qasidah. */
export const qasidahParams = (q: QasidahEntry) => ({ source: QASIDAH_PDF.source, page: q.startPage, qasidah: q.id });

/** Session 20: what the PDF view reads to open an added qasidah (its own PDF, from page 1). */
export const addedQasidahParams = (r: AddedQasidahRecord) => ({ added: r.id });

/** US-061: the qasidah pages of the website list, in its order. */
function sitePages(config: AppConfig): PageNode[] {
  const list = findNode(config.resources, QASIDAH_LIST_ID);
  return list && isMenu(list) ? list.children.filter((n): n is PageNode => n.type === "page") : [];
}

function Names({ arabic, transliteration }: { arabic: string | null; transliteration: string }) {
  return (
    <>
      {arabic !== null && (
        <span className="qasidah-tile__ar" lang="ar" dir="rtl" data-qasidah-arabic>
          {arabic}
        </span>
      )}
      <span className="qasidah-tile__tr" data-qasidah-transliteration>
        {transliteration}
      </span>
    </>
  );
}

function AddedTile({ record, onRemoveError }: { record: AddedQasidahRecord; onRemoveError(message: string | null): void }) {
  const nav = useNav();
  const bridge = useHostBridge();
  const store = useConfigStore();
  const logger = useLogger();
  const { readOnly } = useConfigState();
  const [confirming, setConfirming] = useState(false);
  // The error is shown by the view: a failed Remove takes the tile away and puts it back.
  const remove = async () => {
    setConfirming(false);
    onRemoveError(null);
    onRemoveError(await removeQasidah({ bridge, store, logger }, record));
  };
  return (
    <div className="qasidah-tile-wrap">
      <button
        type="button"
        className="qasidah-tile"
        data-qasidah-id={record.id}
        data-qasidah-added
        data-start-page={1}
        onClick={() => nav.push({ view: "pdf", params: addedQasidahParams(record), label: record.transliteration })}
      >
        <Names arabic={record.arabic} transliteration={record.transliteration} />
        <span className="list-row__tag qasidah-tile__tag" data-qasidah-tag>
          {S.addedTag}
        </span>
      </button>
      {confirming ? (
        <div role="alertdialog" aria-label={S.remove} className="qasidah-tile__confirm" data-qasidah-remove-confirm>
          <span>{fillMessage(S.removeConfirm, { name: record.transliteration })}</span>
          <button type="button" className="button" data-qasidah-remove-yes onClick={() => void remove()}>
            {S.removeYes}
          </button>
          <button type="button" className="button" data-qasidah-remove-no onClick={() => setConfirming(false)}>
            {S.removeNo}
          </button>
        </div>
      ) : (
        <button type="button" className="qasidah-tile__remove" aria-label={`${S.remove} ${record.transliteration}`} disabled={readOnly} data-qasidah-remove={record.id} onClick={() => setConfirming(true)}>
          {S.remove}
        </button>
      )}
    </div>
  );
}

export function QasidahView() {
  const nav = useNav();
  const { config, readOnly } = useConfigState();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const title = railEntryLabel("qasidah", config) ?? "";
  const bundled = QASIDAHS.filter((q) => matchesQuery(q, query));
  const site = sitePages(config).filter((n) => matchesQuery({ transliteration: n.label, arabic: null }, query));
  const stale = useWebsiteLists(QASIDAH_LIST_ID);
  const added = addedQasidahs(config).filter((r) => matchesQuery(r, query));
  return (
    <section className="qasidah-view" {...viewAttrs(nav.current)}>
      <div className="qasidah-view__top">
        <div className="qasidah-view__head">
          <h1 className="qasidah-view__title">{title}</h1>
          <span className="qasidah-view__hint">{S.hint}</span>
        </div>
        <div className="qasidah-view__tools">
          <input
            type="search"
            className="qasidah-view__search"
            aria-label={S.search}
            placeholder={S.searchPlaceholder}
            value={query}
            data-qasidah-search
            onChange={(e) => setQuery(e.target.value)}
          />
          {!adding && (
            <button type="button" className="button" disabled={readOnly} data-qasidah-add-open onClick={() => setAdding(true)}>
              {S.add}
            </button>
          )}
        </div>
      </div>
      {adding && <AddQasidah onClose={() => setAdding(false)} />}
      {stale !== null && (
        <p role="status" className="qasidah-view__hint" data-qasidah-stale>
          {stale}
        </p>
      )}
      {removeError && (
        <p role="alert" className="qasidah-add__error" data-qasidah-remove-error>
          {removeError}
        </p>
      )}
      <div className="qasidah-grid" role="group" aria-label={S.grid} data-qasidah-grid>
        {bundled.map((q) => (
          <button
            key={q.id}
            type="button"
            className="qasidah-tile"
            data-qasidah-id={q.id}
            data-start-page={q.startPage}
            onClick={() => nav.push({ view: "pdf", params: qasidahParams(q), label: q.transliteration })}
          >
            <Names arabic={q.arabic} transliteration={q.transliteration} />
          </button>
        ))}
        {site.map((n) => (
          <button key={n.id} type="button" className="qasidah-tile" data-qasidah-page={n.id} data-node-id={n.id} onClick={() => nav.open(n)}>
            <Names arabic={null} transliteration={n.label} />
            <span className="list-row__tag qasidah-tile__tag" data-qasidah-tag>
              {S.siteTag}
            </span>
          </button>
        ))}
        {added.map((r) => (
          <AddedTile key={r.id} record={r} onRemoveError={setRemoveError} />
        ))}
      </div>
      {bundled.length + site.length + added.length === 0 && (
        <p className="qasidah-view__none" data-qasidah-no-match>
          {S.noMatch}
        </p>
      )}
    </section>
  );
}
