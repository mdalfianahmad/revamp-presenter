/**
 * PageStore (SESSIONS.md "One owner for every shared value"): where fetched pages are kept, so a
 * page can be shown again without the network, and what each page turned out to be (slides or
 * text) for the itinerary tag (US-009-AC5). Session 5 built the interface; session 6 keeps the
 * pages on disk in the offline cache (`src/offline/disk-store.ts`), keyed by URL (US-043-AC6).
 */
import type { HostBridge } from "../platform/bridge";
import type { FoundKind } from "../nav/tags";
import { createDiskPageStore } from "../offline/disk-store";
import type { PageEntry } from "../offline/record";
import type { ExtractedPage } from "./extract";

export interface PageStore {
  /** The saved copy of the page at `url`, or null when there is none. */
  get(url: string): Promise<ExtractedPage | null>;
  /** The saved copy with what it was found to be and the date it was saved, or null when there is none. */
  getEntry(url: string): Promise<PageEntry | null>;
  /** Keep a page that was just fetched, and what it was found to be under `render: auto`. */
  put(url: string, page: ExtractedPage, found: FoundKind): Promise<void>;
  /** What the page at `url` was found to be, once it has been fetched; undefined before. */
  foundKind(url: string): FoundKind | undefined;
  /** Called after every `put`. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

const stores = new WeakMap<HostBridge, PageStore>();

/** The window's one PageStore (one per bridge): the disk store. */
export function pageStoreFor(bridge: HostBridge): PageStore {
  let store = stores.get(bridge);
  if (!store) {
    store = createDiskPageStore(bridge);
    stores.set(bridge, store);
  }
  return store;
}
