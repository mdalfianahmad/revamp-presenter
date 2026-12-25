/**
 * Host UI state of the live preview panel (session 14): whether the presenter collapsed it, and
 * (session 34) which of the two panes has the large area: the live preview or the private view.
 * Remembered for the life of the host window (the session) and kept here only: it is never part
 * of presenting state, never published and never seen by the audience page.
 */
import { useSyncExternalStore } from "react";

/** The pane in the large area; the other one is in the side panel (or, collapsed, not shown). */
export type MainPane = "browse" | "live";

let collapsed = false;
let mainPane: MainPane = "browse";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLivePanelCollapsed(value: boolean): void {
  if (collapsed === value) return;
  collapsed = value;
  // A hidden preview cannot be the large pane; shown again, it starts in the side panel.
  if (value) mainPane = "browse";
  for (const l of listeners) l();
}

/** Give a pane the large area. A collapsed preview stays collapsed (US-032-AC5). */
export function setMainPane(value: MainPane): void {
  if (mainPane === value || (value === "live" && collapsed)) return;
  mainPane = value;
  for (const l of listeners) l();
}

/** Tests only: back to the start of a session (expanded, private view large). */
export function resetLivePanel(): void {
  setMainPane("browse");
  setLivePanelCollapsed(false);
}

export function useLivePanelCollapsed(): boolean {
  return useSyncExternalStore(subscribe, () => collapsed, () => collapsed);
}

export function useMainPane(): MainPane {
  return useSyncExternalStore(subscribe, () => mainPane, () => mainPane);
}
