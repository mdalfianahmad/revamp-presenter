/**
 * Navigation model: a pure reducer over a path of entries (Home first). No React, no I/O.
 * Routes are named by `view`; what a view needs is in `params` (US-008-AC4, US-009-AC2/3).
 */
import { isKnownNode, isMenu, type AppConfig, type MenuNode, type Programme, type ResourceNode } from "../config/schema";
import { NAV_STRINGS } from "./strings";

export type ViewName = "home" | "hub" | "list" | "page" | "quran" | "pdf" | "sunnah" | "settings";
export type NavParams = Record<string, string | number>;

export interface NavEntry {
  view: ViewName;
  /** The resource node this entry shows or opens, when it has one. */
  nodeId?: string;
  params?: NavParams;
}

export interface NavState {
  /** Home first; the last entry is the current view. */
  stack: NavEntry[];
}

export type RailView = "quran" | "sunnah" | "settings";

export type NavAction =
  | { type: "open"; node: ResourceNode; config: AppConfig }
  | { type: "home" }
  | { type: "back" }
  | { type: "rail"; target: RailView; config: AppConfig };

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

function railEntry(target: RailView, config: AppConfig): NavEntry {
  if (target === "quran") {
    const last = config.quran.lastSurah;
    const surah = typeof last === "number" && Number.isInteger(last) && last >= 1 && last <= 114 ? last : 1;
    return { view: "quran", params: { mode: "surah", surah } };
  }
  return { view: target };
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
      return { stack: [HOME_ENTRY, railEntry(action.target, action.config)] };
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
  return NAV_STRINGS.views[entry.view as RailView] ?? NAV_STRINGS.views.missing;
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
