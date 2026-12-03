import { useState } from "react";
import { useConfigState, useConfigStore } from "../../../config/react";
import type { PageNode, QuranNode, ResourceNode } from "../../../config/schema";
import { seedResources } from "../../../config/seed";
import { parseSurah, validateLabel, validateSurah, validateUrl } from "../../../config/validate";
import { findNode, flattenTree } from "../../../nav/model";
import { EditableField } from "./EditableField";
import { INDENT_PX, RESOURCE_STRINGS as S } from "./strings";
import "./resources.css";

const isPage = (node: ResourceNode): node is PageNode => node.type === "page";
const isSurahQuran = (node: ResourceNode): node is QuranNode => node.type === "quran" && (node as QuranNode).mode === "surah";

/** One row: the node's label, plus its URL (page) or surah number (whole-surah quran). */
function Row({ node, depth, readOnly }: { node: ResourceNode; depth: number; readOnly: boolean }) {
  const store = useConfigStore();
  // Each commit changes one field of one node on a copy of the config; the store saves it.
  const edit = (change: (target: ResourceNode) => void) =>
    void store.update((draft) => {
      const target = findNode(draft.resources, node.id);
      if (target) change(target);
    });
  return (
    <div
      className="res-row"
      role="group"
      aria-label={node.label}
      data-node-id={node.id}
      data-depth={depth}
      style={{ paddingLeft: `${depth * INDENT_PX}px` }}
    >
      <EditableField
        field="label"
        name={S.label}
        value={node.label}
        readOnly={readOnly}
        validate={validateLabel}
        onCommit={(v) => edit((t) => (t.label = v))}
      />
      {isPage(node) && (
        <EditableField
          field="url"
          name={S.url}
          value={node.url}
          readOnly={readOnly}
          validate={validateUrl}
          onCommit={(v) => edit((t) => ((t as PageNode).url = v))}
        />
      )}
      {isSurahQuran(node) && (
        <EditableField
          field="surah"
          name={S.surah}
          value={node.surah === undefined ? "" : String(node.surah)}
          readOnly={readOnly}
          validate={validateSurah}
          onCommit={(v) => edit((t) => ((t as QuranNode).surah = parseSurah(v) ?? undefined))}
        />
      )}
    </div>
  );
}

/** Settings card "Resource links": every node of the tree, indented by level, in one list (US-041). */
export function ResourcesCard() {
  const { config, readOnly } = useConfigState();
  const store = useConfigStore();
  const [confirming, setConfirming] = useState(false);
  const restore = () => {
    setConfirming(false);
    // Only `resources` is replaced; every other setting stays (US-041-AC6).
    void store.update((draft) => {
      draft.resources = seedResources();
    });
  };
  return (
    <div className="card card--wide" data-card="resources">
      <h2>
        {S.title} <small>{S.subtitle}</small>
      </h2>
      {readOnly && <p className="field-error">{S.readOnly}</p>}
      <div className="res-list" data-resource-list>
        {flattenTree(config.resources).map(({ node, depth }) => (
          <Row key={node.id} node={node} depth={depth} readOnly={readOnly} />
        ))}
      </div>
      <div className="res-actions">
        {confirming ? (
          <div role="alertdialog" aria-label={S.restore} className="res-confirm">
            <span>{S.confirmTitle}</span>
            <button type="button" className="button" onClick={restore}>
              {S.confirmYes}
            </button>
            <button type="button" className="button" onClick={() => setConfirming(false)}>
              {S.confirmNo}
            </button>
          </div>
        ) : (
          <button type="button" className="button" disabled={readOnly} onClick={() => setConfirming(true)}>
            {S.restore}
          </button>
        )}
      </div>
    </div>
  );
}
