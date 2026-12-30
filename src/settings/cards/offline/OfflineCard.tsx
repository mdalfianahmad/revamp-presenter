/**
 * Settings card "Prepare for offline" (US-042): the button, progress with Cancel, the summary of
 * the last run and "Last prepared: date and time, n pages, n images, size". The run itself lives
 * in `src/offline/controller.ts`, so it goes on when the person leaves Settings.
 */
import { useEffect, useSyncExternalStore } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { useConfigStore } from "../../../config/react";
import { useLogger } from "../../../log/react";
import { prepareControllerFor, type LastPrepared } from "../../../offline/controller";
import { count, formatSize, formatStamp } from "../../../offline/format";
import type { PrepareItem, PrepareSummary } from "../../../offline/prepare";
import { OFFLINE_STRINGS as S } from "../../../offline/strings";
import { syncResources } from "../../../resources/sync";
import { fillMessage } from "../../../slides/strings";
import "./offline-card.css";

function lastLine(last: LastPrepared | null): string {
  if (!last) return S.neverPrepared;
  return fillMessage(S.lastPrepared, {
    date: formatStamp(last.preparedAt),
    pages: count(S.pages, last.pages),
    images: count(S.images, last.images),
    size: formatSize(last.bytes),
  });
}

function Item({ item }: { item: PrepareItem }) {
  return (
    <li className="offline-card__item" data-item-status={item.status}>
      <span data-item-name>{item.name}</span>
      {item.status === "failed" && (
        <>
          <span className="offline-card__url" data-item-url>
            {item.url}
          </span>
          <span className="offline-card__code" data-item-code>
            {item.code}
          </span>
        </>
      )}
      {item.status === "not-saved" && <span className="offline-card__note">{S.notSaved}</span>}
    </li>
  );
}

function Group({ heading, items }: { heading: string; items: PrepareItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className="offline-card__group">
      <h3>{fillMessage(heading, { n: items.length })}</h3>
      <ul>
        {items.map((item) => (
          <Item key={`${item.kind}:${item.url}`} item={item} />
        ))}
      </ul>
    </section>
  );
}

function Summary({ summary }: { summary: PrepareSummary }) {
  return (
    <div className="offline-card__summary" data-offline-summary>
      <h3>{S.summaryTitle}</h3>
      {summary.cancelled && <p>{S.summaryCancelled}</p>}
      {summary.saved.length === 0 && <p>{S.nothingSaved}</p>}
      <Group heading={S.failedHeading} items={summary.failed} />
      <Group heading={S.notSavedHeading} items={summary.notSaved} />
      <Group heading={S.savedHeading} items={summary.saved} />
    </div>
  );
}

export function OfflineCard() {
  const bridge = useHostBridge();
  const logger = useLogger();
  const configStore = useConfigStore();
  const controller = prepareControllerFor(bridge);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  useEffect(() => {
    void controller.loadLast();
  }, [controller]);

  return (
    <div className="card offline-card" data-card="offline">
      <h2>{S.cardTitle}</h2>
      <p className="offline-card__hint">{S.cardHint}</p>
      <div className="offline-card__row">
        <button type="button" className="button" data-offline-prepare disabled={state.running} onClick={() => void controller.start({ before: () => syncResources({ bridge, store: configStore, logger }), root: () => configStore.getState().config.resources, logger })}>
          {S.prepare}
        </button>
        {state.running && (
          <button type="button" className="button" data-offline-cancel disabled={state.cancelling} onClick={() => controller.cancel()}>
            {S.cancel}
          </button>
        )}
      </div>
      {state.running && (
        <p className="offline-card__progress" role="status" data-offline-progress>
          {state.progress ? `${fillMessage(S.progress, { n: state.progress.n, total: state.progress.total })} · ${state.progress.name}` : ""}
        </p>
      )}
      {state.cancelling && (
        <p className="offline-card__note" data-offline-cancelling>
          {S.cancelling}
        </p>
      )}
      {state.lastLoaded && (
        <p className="offline-card__last" data-offline-last>
          {lastLine(state.last)}
        </p>
      )}
      {state.summary && !state.running && <Summary summary={state.summary} />}
    </div>
  );
}
