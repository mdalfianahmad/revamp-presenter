/**
 * What an auto page was found to be, for its itinerary tag (US-009-AC5). Undefined until the
 * page has been fetched once; updates when the PageStore keeps a page.
 */
import { useCallback, useSyncExternalStore } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import type { ResourceNode } from "../config/schema";
import type { FoundKind } from "../nav/tags";
import { pageStoreFor } from "./store";

export function useFoundKind(node: ResourceNode): FoundKind | undefined {
  const store = pageStoreFor(useHostBridge());
  const url = node.type === "page" ? (node as { url?: string }).url : undefined;
  const read = useCallback(() => (url ? store.foundKind(url) : undefined), [store, url]);
  return useSyncExternalStore(store.subscribe, read, read);
}
