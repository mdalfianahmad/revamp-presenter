/**
 * Host UI state of the live preview panel (session 14): whether the presenter collapsed it.
 * Remembered for the life of the host window (the session) and kept here only: it is never part
 * of presenting state, never published and never seen by the audience page.
 */
import { useSyncExternalStore } from "react";

let collapsed = false;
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
  for (const l of listeners) l();
}

/** Tests only: back to the start of a session (expanded). */
export function resetLivePanel(): void {
  setLivePanelCollapsed(false);
}

export function useLivePanelCollapsed(): boolean {
  return useSyncExternalStore(subscribe, () => collapsed, () => collapsed);
}
