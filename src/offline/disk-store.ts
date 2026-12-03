/**
 * The disk PageStore (US-043): pages kept in the offline cache through the bridge, keyed by URL
 * (AC6). Replaces session 5's in-memory store at `pageStoreFor`. What each page was found to be
 * is also kept in memory, so the itinerary tag can read it at once (`foundKind`).
 */
import type { FoundKind } from "../nav/tags";
import type { ExtractedPage } from "../pages/extract";
import type { PageStore } from "../pages/store";
import type { HostBridge } from "../platform/bridge";
import { encodeBody, parseRecord, type PageEntry } from "./record";

export function createDiskPageStore(bridge: Pick<HostBridge, "cachePageGet" | "cachePagePut">): PageStore {
  const found = new Map<string, FoundKind>();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of [...listeners]) l();
  };
  return {
    async getEntry(url): Promise<PageEntry | null> {
      let text: string | null;
      try {
        text = await bridge.cachePageGet(url);
      } catch {
        return null;
      }
      const entry = text === null ? null : parseRecord(text, url);
      if (entry && !found.has(url)) found.set(url, entry.found);
      return entry;
    },
    async get(url): Promise<ExtractedPage | null> {
      return (await this.getEntry(url))?.page ?? null;
    },
    async put(url, page, kind) {
      found.set(url, kind);
      try {
        await bridge.cachePagePut(url, encodeBody(page, kind));
      } finally {
        notify();
      }
    },
    foundKind: (url) => found.get(url),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
