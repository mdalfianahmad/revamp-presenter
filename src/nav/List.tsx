import { useConfigState } from "../config/react";
import { isKnownNode, isMenu, type MenuNode, type ResourceNode } from "../config/schema";
import { viewAttrs } from "./attrs";
import { findNode, programmeFor } from "./model";
import { NAV_STRINGS } from "./strings";
import { TabRow } from "./TabRow";
import { openTab, tabsOf } from "./tabs";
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

/**
 * Session 19: a menu inside a list is a group: its label as a heading (h2 for a section, h3 below),
 * then its own items, numbered from 1, then its own groups.
 */
function Group({ node, depth }: { node: MenuNode; depth: number }) {
  const Heading = depth === 1 ? "h2" : "h3";
  return (
    <section className={`list__group list__group--d${depth}`} data-list-group={node.id} data-node-id={node.id} data-group-depth={depth} aria-label={node.label}>
      <Heading className="list__group-title" data-group-title>{node.label}</Heading>
      <Items nodes={node.children} depth={depth} />
    </section>
  );
}

/** The rows of a list (or group) in one grid, numbered in order, and any groups after their row run. */
function Items({ nodes, depth }: { nodes: ResourceNode[]; depth: number }) {
  const rows = nodes.filter((n) => !isMenu(n));
  const groups = nodes.filter(isMenu);
  return (
    <>
      {(rows.length > 0 || groups.length === 0) && (
        <div className="list__rows">
          {rows.map((child, i) => (
            <Row key={child.id} node={child} number={i + 1} />
          ))}
        </div>
      )}
      {groups.map((g) => (
        <Group key={g.id} node={g} depth={depth + 1} />
      ))}
    </>
  );
}

/** The list's groups as tabs, and the open one's items; groups inside it are headings. */
function TabbedItems({ list }: { list: MenuNode }) {
  const nav = useNav();
  const tabs = tabsOf(list);
  const open = openTab(tabs, nav.current);
  if (!open) return null;
  return (
    <>
      <TabRow label={list.label} tabs={tabs} selected={open.id} onSelect={nav.selectTab} />
      <div key={open.id} className="list__panel" role="tabpanel" aria-label={open.label} data-tab-panel={open.id}>
        <Items nodes={open.nodes} depth={0} />
      </div>
    </>
  );
}

/**
 * A numbered list of a menu's items: an itinerary (READ, NOR, US-009), or session 19's Resources
 * list, whose sections and subgroups are menus shown as headings. `node` is the menu (default: the
 * node of the current navigation entry); `hint` the line beside the title; `note` a
 * line under it (US-060: the website could not be read); `tabbed` one tab per group (US-064).
 */
export function List({ node: given, hint = NAV_STRINGS.itineraryHint, note = null, tabbed = false }: { node?: MenuNode; hint?: string; note?: string | null; tabbed?: boolean } = {}) {
  const { config } = useConfigState();
  const nav = useNav();
  const node = given ?? (nav.current.nodeId ? findNode(config.resources, nav.current.nodeId) : undefined);
  if (!node || !isMenu(node)) return <section className="list" {...viewAttrs(nav.current)} />;
  return (
    <section className="list" data-programme={programmeFor(config.resources, node.id)} {...viewAttrs(nav.current)}>
      <div className="list__head">
        <h1 className="list__title">{node.label}</h1>
        <span className="list__hint">{hint}</span>
      </div>
      {note !== null && (
        <p role="status" className="list__hint" data-resources-stale>
          {note}
        </p>
      )}
      {tabbed ? <TabbedItems list={node} /> : <Items nodes={node.children} depth={0} />}
    </section>
  );
}
