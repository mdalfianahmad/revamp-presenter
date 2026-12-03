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
