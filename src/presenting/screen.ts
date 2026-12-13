/**
 * Whether an audience window can exist (US-028-AC8): a second display, or the big-window
 * fallback (`display.fallbackWindow`). Display detection belongs to the displays area
 * (session 4), which reports it with `setSecondDisplay`. Until it does, the app behaves as it
 * does today: the audience window is always created on start, so a second display is assumed.
 */
import { useSyncExternalStore } from "react";

let secondDisplay = true;
const listeners = new Set<() => void>();

export function setSecondDisplay(value: boolean): void {
  if (value === secondDisplay) return;
  secondDisplay = value;
  for (const l of listeners) l();
}

export function hasSecondDisplay(): boolean {
  return secondDisplay;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSecondDisplay(): boolean {
  return useSyncExternalStore(subscribe, hasSecondDisplay, hasSecondDisplay);
}

/** No second display and the big-window option off: nowhere to show the audience. */
export function audienceCanExist(second: boolean, fallbackWindow: boolean): boolean {
  return second || fallbackWindow;
}

/**
 * Session 28 (US-054): whether tablet displays are running (the tablet server is listening, with or
 * without a tablet connected). Reported by the host's tablet runtime from the remote status; the
 * presenting reducer never reads it, the Send gate is given it.
 */
let tabletsRunning = false;
const tabletListeners = new Set<() => void>();

export function setTabletsRunning(value: boolean): void {
  if (value === tabletsRunning) return;
  tabletsRunning = value;
  for (const l of tabletListeners) l();
}

export function areTabletsRunning(): boolean {
  return tabletsRunning;
}

function subscribeTablets(listener: () => void) {
  tabletListeners.add(listener);
  return () => tabletListeners.delete(listener);
}

export function useTabletsRunning(): boolean {
  return useSyncExternalStore(subscribeTablets, areTabletsRunning, areTabletsRunning);
}

/**
 * Where Send can present (US-028-AC8, US-054-AC1): an audience window when one can exist; else the
 * tablets alone while tablet displays run; else nowhere.
 */
export type PresentTarget = "screen" | "tablets" | "none";

export function presentTarget(audienceWindowCanExist: boolean, tablets: boolean): PresentTarget {
  if (audienceWindowCanExist) return "screen";
  return tablets ? "tablets" : "none";
}
