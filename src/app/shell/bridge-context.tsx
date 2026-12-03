/** The host bridge for components that need it (for example "Open log folder"). */
import { createContext, useContext, type ReactNode } from "react";
import type { HostBridge } from "../../platform/bridge";

const Ctx = createContext<HostBridge | null>(null);

export function BridgeProvider({ bridge, children }: { bridge: HostBridge; children: ReactNode }) {
  return <Ctx.Provider value={bridge}>{children}</Ctx.Provider>;
}

export function useHostBridge(): HostBridge {
  const bridge = useContext(Ctx);
  if (!bridge) throw new Error("useHostBridge needs a BridgeProvider");
  return bridge;
}
