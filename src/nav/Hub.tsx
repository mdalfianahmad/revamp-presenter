import { useConfigState } from "../config/react";
import { isKnownNode, isMenu, type MenuNode, type ResourceNode } from "../config/schema";
import { viewAttrs } from "./attrs";
import { findNode, programmeFor } from "./model";
import { itemTag } from "./tags";
import { useNav } from "./NavProvider";
import { unsupportedMessage, useUnsupportedReport } from "./Unsupported";
import "./nav.css";

function UnsupportedTile({ node, number }: { node: ResourceNode; number: string }) {
  useUnsupportedReport(node.id);
  return (
    <button type="button" className="hub-tile hub-tile--unsupported" disabled data-node-id={node.id} data-label={node.label}>
      <span className="hub-tile__top"><span className="hub-tile__n">{number}</span></span>
      <span>
        <span className="hub-tile__label">{node.label}</span>
        <span className="hub-tile__note">{unsupportedMessage()}</span>
      </span>
    </button>
  );
}

function HubTile({ node, index }: { node: ResourceNode; index: number }) {
  const nav = useNav();
  const number = String(index + 1).padStart(2, "0");
  if (!isKnownNode(node)) return <UnsupportedTile node={node} number={number} />;
  return (
    <button
      type="button"
      className="hub-tile"
      aria-label={node.label}
      data-node-id={node.id}
      data-label={node.label}
      onClick={() => nav.open(node)}
    >
      <span className="hub-tile__top">
        <span className="hub-tile__n">{number}</span>
        <span className="hub-tile__kind">{itemTag(node)}</span>
      </span>
      <span className="hub-tile__label">{node.label}</span>
    </button>
  );
}

/**
 * A programme hub, the CLASS submenu (US-008) or the Mawlid menu (US-058): one tile per child, in the
 * programme colour. `node` is the menu (default: the node of the current navigation entry).
 */
export function Hub({ node: given }: { node?: MenuNode } = {}) {
  const { config } = useConfigState();
  const nav = useNav();
  const node = given ?? (nav.current.nodeId ? findNode(config.resources, nav.current.nodeId) : undefined);
  if (!node || !isMenu(node)) return <section className="hub" {...viewAttrs(nav.current)} />;
  const programme = programmeFor(config.resources, node.id);
  return (
    <section className="hub" data-programme={programme} {...viewAttrs(nav.current)}>
      <h1 className="hub__title">{node.label}</h1>
      <div className="hub__tiles" style={{ gridTemplateColumns: `repeat(${Math.max(node.children.length, 1)}, minmax(0, 1fr))` }}>
        {node.children.map((child, i) => (
          <HubTile key={child.id} node={child} index={i} />
        ))}
      </div>
    </section>
  );
}
