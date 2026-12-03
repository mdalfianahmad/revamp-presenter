import { useState } from "react";
import { useConfigState, useConfigStore } from "../../../config/react";
import { isKnownNode, type ResourceNode } from "../../../config/schema";
import { seedResources } from "../../../config/seed";
import { parseSurah, validateLabel, validateSurah, validateUrl } from "../../../config/validate";
import { findNode, flattenTree } from "../../../nav/model";
import { EditableField } from "./EditableField";
import { RESOURCE_STRINGS as S } from "./strings";
import "./resources.css";

/** Set one field of one node, on a copy of the config (the store saves it). */
function useNodeEditor() {
  const store = useConfigStore();
  return (id: string, change: (node: ResourceNode) => void) =>
    store.update((draft) => {
      const node = findNode(draft.resources, id);
      if (node) change(node);
    });
}

function Row({ node, depth }: { node: ResourceNode; depth: number }) {
  const edit = useNodeEditor();
  const { readOnly } = useConfigState();
  const isPage = node.type === "page";
  const isSurah = node.type === "quran" && (node as { mode?: string }).mode === "surah";
  return (
    <div
      className="res-row"
      role="group"
      aria-label={node.label}
      data-node-id={node.id}
      data-depth={depth}
      style={{ paddingLeft: `${depth * 22}px` }}
    >
      <EditableField
        field="label"
        name={S.label}
        value={node.label}
        validate={validateLabel}
        onCommit={(v) => void edit(node.id, (n) => void (n.label = v))}
      />
      {isPage && isKnownNode(node) && (
        <EditableField
          field="url"
          name={S.url}
          value={String((node as { url?: string }).url ?? "")}
          validate={validateUrl}
          onCommit={(v) => void edit(node.id, (n) => void ((n as { url: string }).url = v))}
        />
      )}
      {isSurah && (
        <EditableField
          field="surah"
          name={S.surah}
          value={String((node as { surah?: number }).surah ?? "")}
          validate={validateSurah}
          onCommit={(v) => void edit(node.id, (n) => void ((n as { surah?: number }).surah = parseSurah(v) ?? undefined))}
        />
      )}
      {readOnly && null}
    </div>
  );
}

/** Settings card "Resource links": every node of the tree, indented by level (US-041). */
export function ResourcesCard() {
  const { config, readOnly } = useConfigState();
  const store = useConfigStore();
  const [confirming, setConfirming] = useState(false);
  const rows = flattenTree(config.resources);
  return (
    <div className="card card--wide" data-card="resources">
      <h2>
        {S.title} <small>{S.subtitle}</small>
      </h2>
      {readOnly && <p className="field-error">{S.readOnly}</p>}
      <div className="res-list" data-resource-list>
        {rows.map(({ node, depth }) => (
          <Row key={node.id} node={node} depth={depth} />
        ))}
      </div>
      <div className="res-actions">
        {!confirming ? (
          <button type="button" className="button" onClick={() => setConfirming(true)}>
            {S.restore}
          </button>
        ) : (
          <div role="alertdialog" aria-label={S.restore} className="res-confirm">
            <span>{S.confirmTitle}</span>
            <button
              type="button"
              className="button"
              onClick={() => {
                setConfirming(false);
                void store.update((draft) => {
                  draft.resources = seedResources();
                });
              }}
            >
              {S.confirmYes}
            </button>
            <button type="button" className="button" onClick={() => setConfirming(false)}>
              {S.confirmNo}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
