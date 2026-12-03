/**
 * PageStore (SESSIONS.md "One owner for every shared value"): where fetched pages are kept, so a
 * page can be shown again without the network, and what each page turned out to be (slides or
 * text) for the itinerary tag (US-009-AC5). Session 5 builds the interface and an in-memory
 * implementation; session 6 adds the disk implementation and swaps it in `pageStoreFor`.
 */
import type { HostBridge } from "../platform/bridge";
import type { FoundKind } from "../nav/tags";
import type { ExtractedPage } from "./extract";

export interface PageStore {
  /** The saved copy of the page at `url`, or null when there is none. */
  get(url: string): Promise<ExtractedPage | null>;
  /** Keep a page that was just fetched, and what it was found to be under `render: auto`. */
  put(url: string, page: ExtractedPage, found: FoundKind): Promise<void>;
  /** What the page at `url` was found to be, once it has been fetched; undefined before. */
  foundKind(url: string): FoundKind | undefined;
  /** Called after every `put`. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** A PageStore held in memory for the life of the window. Nothing is written to disk. */
export function createMemoryPageStore(): PageStore {
  const pages = new Map<string, ExtractedPage>();
  const found = new Map<string, FoundKind>();
  const listeners = new Set<() => void>();
  return {
    async get(url) {
      const page = pages.get(url);
      return page ? structuredClone(page) : null;
    },
    async put(url, page, kind) {
      pages.set(url, structuredClone(page));
      found.set(url, kind);
      for (const l of [...listeners]) l();
    },
    foundKind: (url) => found.get(url),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const stores = new WeakMap<HostBridge, PageStore>();

/** The window's one PageStore (one per bridge). Session 6 returns the disk store here. */
export function pageStoreFor(bridge: HostBridge): PageStore {
  let store = stores.get(bridge);
  if (!store) {
    store = createMemoryPageStore();
    stores.set(bridge, store);
  }
  return store;
}
