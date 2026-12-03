/** Navigation state for the host window: one reducer, shared through context. */
import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from "react";
import { useConfigState } from "../config/react";
import type { ResourceNode } from "../config/schema";
import { currentEntry, initialNav, navReducer, type NavEntry, type NavState, type RailView } from "./model";

export interface NavApi {
  state: NavState;
  current: NavEntry;
  open(node: ResourceNode): void;
  goHome(): void;
  back(): void;
  openRail(target: RailView): void;
}

const Ctx = createContext<NavApi | null>(null);

export function NavProvider({ children }: { children: ReactNode }) {
  const { config } = useConfigState();
  const [state, dispatch] = useReducer(navReducer, undefined, initialNav);
  const open = useCallback((node: ResourceNode) => dispatch({ type: "open", node, config }), [config]);
  const openRail = useCallback((target: RailView) => dispatch({ type: "rail", target, config }), [config]);
  const goHome = useCallback(() => dispatch({ type: "home" }), []);
  const back = useCallback(() => dispatch({ type: "back" }), []);
  const api = useMemo<NavApi>(
    () => ({ state, current: currentEntry(state), open, goHome, back, openRail }),
    [state, open, goHome, back, openRail],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useNav(): NavApi {
  const api = useContext(Ctx);
  if (!api) throw new Error("useNav needs a NavProvider");
  return api;
}
