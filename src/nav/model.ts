/**
 * Navigation model: a pure reducer over a path of entries (Home first). No React, no I/O.
 * Routes are named by `view`; what a view needs is in `params` (US-008-AC4, US-009-AC2/3).
 */
import { isKnownNode, isMenu, isSurahNumber, SURAH_MIN, type AppConfig, type MenuNode, type Programme, type RailEntry, type ResourceNode } from "../config/schema";
import { NAV_STRINGS } from "./strings";

/** `resources`, `qasidah`, `mawlid` and `pdfs` are rail entries from config `rail.entries`. */
export type ViewName = "home" | "hub" | "list" | "page" | "quran" | "pdf" | "sunnah" | "settings" | "resources" | "qasidah" | "mawlid" | "pdfs";
export type NavParams = Record<string, string | number>;

export interface NavEntry {
  view: ViewName;
  /** The resource node this entry shows or opens, when it has one. */
  nodeId?: string;
  params?: NavParams;
  /** Session 17: the label of an entry that is not a config node (a qasidah), from its owning data module. */
  label?: string;
}

export interface NavState {
  /** Home first; the last entry is the current view. */
  stack: NavEntry[];
}

export type RailView = "quran" | "sunnah" | "settings" | RailEntry["view"];

export type NavAction =
  | { type: "open"; node: ResourceNode; config: AppConfig }
  | { type: "home" }
  | { type: "back" }
  /** `tab` (US-063-AC5): the tab the view opens on. */
  | { type: "rail"; target: RailView; config: AppConfig; tab?: string }
  /** US-064: choose a tab of the current view. Kept in its entry, so Back returns to it. */
  | { type: "tab"; tab: string }
  /** Session 17: open an entry that is not a config node (a qasidah's slides) on top of the path. */
  | { type: "push"; entry: NavEntry };

export const HOME_ENTRY: NavEntry = { view: "home" };

export function initialNav(): NavState {
  return { stack: [HOME_ENTRY] };
}

export function currentEntry(state: NavState): NavEntry {
  return state.stack[state.stack.length - 1];
}

/** The entry that opening `node` leads to; null when the node's type is unknown (US-008-AC5). */
export function entryForNode(node: ResourceNode, config: AppConfig): NavEntry | null {
  if (!isKnownNode(node)) return null;
  switch (node.type) {
    case "menu":
      return { view: node.layout === "list" ? "list" : "hub", nodeId: node.id };
    case "page":
      return { view: "page", nodeId: node.id };
    case "quran":
      return node.mode === "juz"
        ? { view: "quran", nodeId: node.id, params: { mode: "juz", juz: config.quran.lastJuz } }
        : { view: "quran", nodeId: node.id, params: { mode: "surah", surah: node.surah ?? 1 } };
    case "pdf":
      return { view: "pdf", nodeId: node.id, params: { slot: node.slot } };
  }
}

function railEntry(target: RailView, config: AppConfig, tab?: string): NavEntry {
  if (target === "quran") {
    const last = config.quran.lastSurah;
    const surah = isSurahNumber(last) ? last : SURAH_MIN;
    return { view: "quran", params: { mode: "surah", surah } };
  }
  return tab === undefined ? { view: target } : { view: target, params: { tab } };
}

export function navReducer(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case "open": {
      const entry = entryForNode(action.node, action.config);
      return entry ? { stack: [...state.stack, entry] } : state;
    }
    case "home":
      return state.stack.length === 1 ? state : initialNav();
    case "back":
      return state.stack.length > 1 ? { stack: state.stack.slice(0, -1) } : state;
    case "rail":
      return { stack: [HOME_ENTRY, railEntry(action.target, action.config, action.tab)] };
    case "tab": {
      const entry = currentEntry(state);
      return { stack: [...state.stack.slice(0, -1), { ...entry, params: { ...entry.params, tab: action.tab } }] };
    }
    case "push":
      return { stack: [...state.stack, action.entry] };
  }
}

export function findNode(root: ResourceNode, id: string): ResourceNode | undefined {
  if (root.id === id) return root;
  if (isMenu(root)) {
    for (const child of root.children) {
      const hit = findNode(child, id);
      if (hit) return hit;
    }
  }
  return undefined;
}

/** Every node of the tree, depth first, with its depth (root is depth 0). */
export function flattenTree(root: ResourceNode, depth = 0): { node: ResourceNode; depth: number }[] {
  const out = [{ node: root, depth }];
  if (isMenu(root)) for (const child of root.children) out.push(...flattenTree(child, depth + 1));
  return out;
}

/** The label shown for an entry, read from config (so an edit shows without a restart). */
export function labelFor(entry: NavEntry, config: AppConfig): string {
  if (entry.view === "home") return config.resources.label;
  if (entry.nodeId) return findNode(config.resources, entry.nodeId)?.label ?? NAV_STRINGS.views.missing;
  if (entry.label !== undefined) return entry.label;
  const added = railEntryLabel(entry.view, config);
  if (added !== undefined) return added;
  return NAV_STRINGS.views[entry.view as keyof typeof NAV_STRINGS.views] ?? NAV_STRINGS.views.missing;
}

/** Session 17: the label config `rail.entries` gives a view, if it lists that view. */
export function railEntryLabel(view: ViewName, config: AppConfig): string | undefined {
  const entries = Array.isArray(config.rail?.entries) ? config.rail.entries : [];
  const hit = entries.find((e) => typeof e === "object" && e !== null && e.view === view && typeof e.label === "string");
  return hit?.label;
}

/** Programme colour for a hub: the nearest programme on the path from Home to the node. */
export function programmeFor(root: MenuNode, nodeId: string | undefined): Programme {
  let found: Programme = "revamp";
  const walk = (node: ResourceNode, trail: Programme | undefined): boolean => {
    const here = isMenu(node) && node.programme ? node.programme : trail;
    if (node.id === nodeId) {
      found = here ?? "revamp";
      return true;
    }
    return isMenu(node) ? node.children.some((c) => walk(c, here)) : false;
  };
  walk(root, undefined);
  return found;
}
