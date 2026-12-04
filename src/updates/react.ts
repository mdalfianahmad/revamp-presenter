/** React access to this window's update store. */
import { useSyncExternalStore } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useLogger } from "../log/react";
import { updatesStoreFor, type UpdatesState, type UpdatesStore } from "./store";

export function useUpdates(): { store: UpdatesStore; state: UpdatesState } {
  const store = updatesStoreFor(useHostBridge(), useLogger());
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { store, state };
}
