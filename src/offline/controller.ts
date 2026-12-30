/**
 * The window's one "Prepare for offline" run (US-042-AC7): the state the Settings card shows, and
 * the only place a run is started. The state lives here, not in the card, so a run goes on when
 * the person leaves Settings and the card finds it again. A second start while a run is in
 * progress is refused (AC7).
 */
import type { MenuNode, PageNode, ResourceNode } from "../config/schema";
import { isMenu } from "../config/schema";
import type { Logger } from "../log/report";
import { findNode } from "../nav/model";
import { pageStoreFor } from "../pages/store";
import type { HostBridge } from "../platform/bridge";
import { runPrepare, type PrepareProgress, type PrepareSummary, type PrepareTarget } from "./prepare";

/** The record of the last finished preparation (US-042-AC5). */
export interface LastPrepared {
  /** When it ended, ISO 8601, stamped by the native side. */
  preparedAt: string;
  pages: number;
  images: number;
  bytes: number;
}

export interface PrepareState {
  running: boolean;
  /** Cancel was pressed; the item in progress is being finished. */
  cancelling: boolean;
  progress: PrepareProgress | null;
  /** The summary of the last run that ended in this window, or null. */
  summary: PrepareSummary | null;
  last: LastPrepared | null;
  /** True once the stored record has been read. */
  lastLoaded: boolean;
}

export interface PrepareContext {
  /** Awaited before the pages are listed (US-060-AC7: read the website's list first). Must not reject. */
  before?(): Promise<unknown>;
  /** The resource tree as it is now. */
  root(): MenuNode;
  logger: Logger;
}

export interface PrepareController {
  getState(): PrepareState;
  subscribe(listener: () => void): () => void;
  /** Start a run; null when one is already in progress. Resolves with its summary. */
  start(context: PrepareContext): Promise<PrepareSummary> | null;
  /** Stop after the item in progress. */
  cancel(): void;
  /** Read the stored "last prepared" record. */
  loadLast(): Promise<void>;
}

/** Every `page` node of the tree, in order, with its link now. */
export function pageTargets(root: ResourceNode): PrepareTarget[] {
  const out: PrepareTarget[] = [];
  const walk = (node: ResourceNode) => {
    if (node.type === "page" && typeof (node as PageNode).url === "string") out.push({ id: node.id, label: node.label, url: (node as PageNode).url });
    if (isMenu(node)) node.children.forEach(walk);
  };
  walk(root);
  return out;
}

function parseLast(text: string | null): LastPrepared | null {
  if (text === null) return null;
  try {
    const { preparedAt, body } = JSON.parse(text) as { preparedAt?: unknown; body?: { pages?: unknown; images?: unknown; bytes?: unknown } };
    const { pages, images, bytes } = body ?? {};
    if (typeof preparedAt !== "string" || typeof pages !== "number" || typeof images !== "number" || typeof bytes !== "number") return null;
    return { preparedAt, pages, images, bytes };
  } catch {
    return null;
  }
}

function createController(bridge: HostBridge): PrepareController {
  let state: PrepareState = { running: false, cancelling: false, progress: null, summary: null, last: null, lastLoaded: false };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<PrepareState>) => {
    state = { ...state, ...patch };
    for (const l of [...listeners]) l();
  };
  let stop = false;

  const loadLast = async () => {
    let last: LastPrepared | null = null;
    try {
      last = parseLast(await bridge.cacheStateGet());
    } catch {
      // A record that cannot be read reads as "never prepared".
    }
    set({ last, lastLoaded: true });
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(context) {
      if (state.running) return null;
      stop = false;
      set({ running: true, cancelling: false, progress: null, summary: null });
      return (async () => {
        let summary: PrepareSummary;
        try {
          await context.before?.();
          summary = await runPrepare({
            bridge,
            store: pageStoreFor(bridge),
            logger: context.logger,
            targets: pageTargets(context.root()),
            currentUrl: (id) => {
              const node = findNode(context.root(), id);
              return node && node.type === "page" ? (node as PageNode).url : undefined;
            },
            stopRequested: () => stop,
            onProgress: (progress) => set({ progress }),
          });
        } finally {
          set({ running: false, cancelling: false, progress: null });
        }
        set({ summary });
        await loadLast();
        return summary;
      })();
    },
    cancel() {
      if (!state.running) return;
      stop = true;
      set({ cancelling: true });
    },
    loadLast,
  };
}

const controllers = new WeakMap<HostBridge, PrepareController>();

/** The window's one controller (one per bridge). */
export function prepareControllerFor(bridge: HostBridge): PrepareController {
  let controller = controllers.get(bridge);
  if (!controller) {
    controller = createController(bridge);
    controllers.set(bridge, controller);
  }
  return controller;
}
