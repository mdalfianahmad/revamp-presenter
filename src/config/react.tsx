/** React access to the config store. */
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import type { ConfigState, ConfigStore } from "./store";

const Ctx = createContext<ConfigStore | null>(null);

export function ConfigProvider({ store, children }: { store: ConfigStore; children: ReactNode }) {
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useConfigStore(): ConfigStore {
  const store = useContext(Ctx);
  if (!store) throw new Error("useConfigStore needs a ConfigProvider");
  return store;
}

/** The current config state; re-renders on every change. */
export function useConfigState(): ConfigState {
  const store = useConfigStore();
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
