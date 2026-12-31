/**
 * Settings card "Update from revamp.sg" (US-063), alone on the Website tab: reads every list that
 * follows a website page and says, by name, what was added, renamed or removed.
 */
import { useState } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../../../config/react";
import { useLogger } from "../../../log/react";
import { syncResources, type ListResult } from "../../../resources/sync";
import { WEBSITE_STRINGS as S } from "./strings";
import "./website.css";

const KINDS = ["added", "renamed", "removed"] as const;
const changed = (l: ListResult) => KINDS.some((k) => l[k].length > 0);

function ListReport({ list }: { list: ListResult }) {
  return (
    <section data-website-list={list.id}>
      <h3>{list.label}</h3>
      {KINDS.filter((k) => list[k].length > 0).map((kind) => (
        <div key={kind}>
          <h4>{S[kind]}</h4>
          <ul>
            {list[kind].map((name, i) => (
              <li key={i} data-website-change={kind}>
                {name}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Report({ lists }: { lists: ListResult[] }) {
  const failed = lists.filter((l) => l.message !== null);
  const news = lists.filter(changed);
  return (
    <>
      {failed.map((l) => (
        <p key={l.id} role="alert" className="field-error" data-website-failed>
          {l.label}: {l.message}
        </p>
      ))}
      {news.map((l) => (
        <ListReport key={l.id} list={l} />
      ))}
      {lists.length === 0 && <p>{S.noLists}</p>}
      {lists.length > 0 && failed.length + news.length === 0 && <p>{S.nothingNew}</p>}
    </>
  );
}

export function WebsiteCard() {
  const bridge = useHostBridge();
  const store = useConfigStore();
  const logger = useLogger();
  const { readOnly } = useConfigState();
  const [reading, setReading] = useState(false);
  const [lists, setLists] = useState<ListResult[] | null>(null);
  const update = async () => {
    setReading(true);
    setLists(null);
    const result = await syncResources({ bridge, store, logger });
    setLists(result.lists);
    setReading(false);
  };
  return (
    <div className="card card--wide" data-card="website">
      <h2>{S.title}</h2>
      <p className="website-card__hint">{S.hint}</p>
      <div>
        <button type="button" className="button" data-website-update disabled={reading || readOnly} onClick={() => void update()}>
          {S.update}
        </button>
      </div>
      <div className="website-card__result" role="status" data-website-result>
        {reading && <p>{S.reading}</p>}
        {lists && <Report lists={lists} />}
      </div>
    </div>
  );
}
