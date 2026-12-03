import { useConfigState } from "../config/react";
import { isKnownNode, isMenu, type ResourceNode } from "../config/schema";
import { viewAttrs } from "./attrs";
import { findNode, programmeFor } from "./model";
import { NAV_STRINGS } from "./strings";
import { itemTag } from "./tags";
import { useFoundKind } from "../pages/found";
import { useNav } from "./NavProvider";
import { unsupportedMessage, useUnsupportedReport } from "./Unsupported";
import "./nav.css";

function UnsupportedRow({ node, number }: { node: ResourceNode; number: number }) {
  useUnsupportedReport(node.id);
  return (
    <button type="button" className="list-row list-row--unsupported" disabled data-node-id={node.id} data-label={node.label}>
      <span className="list-row__n" data-row-number>{number}</span>
      <span className="list-row__label">{node.label} <span className="list-row__note">{unsupportedMessage()}</span></span>
    </button>
  );
}

function Row({ node, number }: { node: ResourceNode; number: number }) {
  const nav = useNav();
  const found = useFoundKind(node);
  if (!isKnownNode(node)) return <UnsupportedRow node={node} number={number} />;
  return (
    <button
      type="button"
      className="list-row"
      aria-label={node.label}
      data-node-id={node.id}
      data-label={node.label}
      onClick={() => nav.open(node)}
    >
      <span className="list-row__n" data-row-number>{number}</span>
      <span className="list-row__label">{node.label}</span>
      <span className="list-row__tag" data-row-tag>{itemTag(node, found)}</span>
    </button>
  );
}

/** A numbered itinerary (READ, NOR): US-009. */
export function List() {
  const { config } = useConfigState();
  const nav = useNav();
  const node = nav.current.nodeId ? findNode(config.resources, nav.current.nodeId) : undefined;
  if (!node || !isMenu(node)) return <section className="list" {...viewAttrs(nav.current)} />;
  return (
    <section className="list" data-programme={programmeFor(config.resources, node.id)} {...viewAttrs(nav.current)}>
      <div className="list__head">
        <h1 className="list__title">{node.label}</h1>
        <span className="list__hint">{NAV_STRINGS.itineraryHint}</span>
      </div>
      <div className="list__rows">
        {node.children.map((child, i) => (
          <Row key={child.id} node={child} number={i + 1} />
        ))}
      </div>
    </section>
  );
}
