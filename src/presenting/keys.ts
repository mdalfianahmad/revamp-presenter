/**
 * The key router (one owner: area F). While the audience is live or black with the presenting
 * keyboard on, the six presenting keys drive the live content and never reach the host view
 * (US-030-AC1, AC2, AC7). In a text field they always go to the field (US-030-AC3). Otherwise
 * every key goes to the host view: views register their key handlers with `useHostKeys`
 * instead of listening on the window themselves.
 */
import { createContext, useContext, useEffect, useRef } from "react";
import { KIND_CONTROLS } from "./applies";
import { PAGE_STEP_VIEWPORTS, SCROLL_STEP_VIEWPORTS } from "./limits";
import type { PresentingState } from "./types";

export const NEXT_KEYS = ["ArrowRight", "ArrowDown", "PageDown"] as const;
export const PREVIOUS_KEYS = ["ArrowLeft", "ArrowUp", "PageUp"] as const;
export const PRESENTING_KEYS: readonly string[] = [...NEXT_KEYS, ...PREVIOUS_KEYS];

/** What a live key asks for; `scroll` gets its measurements when it is dispatched. */
export type LiveKeyAction = { type: "page"; delta: 1 | -1 } | { type: "scroll"; viewports: number };

export type KeyRoute = { to: "input" } | { to: "host" } | { to: "live"; action: LiveKeyAction | null };

const TEXT_SCROLL: Record<string, number> = {
  ArrowDown: SCROLL_STEP_VIEWPORTS,
  ArrowUp: -SCROLL_STEP_VIEWPORTS,
  PageDown: PAGE_STEP_VIEWPORTS,
  PageUp: -PAGE_STEP_VIEWPORTS,
};

/** Where a key press goes. Pure: state, key name, and whether the caret is in a text field. */
export function routeKey(state: PresentingState, key: string, inTextField: boolean): KeyRoute {
  if (!PRESENTING_KEYS.includes(key)) return { to: "host" };
  if (inTextField) return { to: "input" };
  if (state.audience === "idle" || !state.live || state.keyboard === "off") return { to: "host" };
  const applies = KIND_CONTROLS[state.live.kind];
  if (applies.paged) return { to: "live", action: { type: "page", delta: (NEXT_KEYS as readonly string[]).includes(key) ? 1 : -1 } };
  if (applies.scrolls && key in TEXT_SCROLL) return { to: "live", action: { type: "scroll", viewports: TEXT_SCROLL[key] } };
  // Swallowed: the key still must not move the host view.
  return { to: "live", action: null };
}

const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "email", "tel", "password", "number", "date", "time", "datetime-local", "month", "week", ""]);

/** True when key presses at `target` edit text: a text input, a textarea or editable content. */
export function isTextField(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  if (el.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) return true;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(el.type) && !el.readOnly && !el.disabled;
  return false;
}

/** A host view's key handler. Return true when it handled the key (its default is then prevented). */
export type HostKeyHandler = (e: KeyboardEvent) => boolean | void;

export interface HostKeyRegistry {
  register(handler: HostKeyHandler): () => void;
}

export const HostKeysContext = createContext<HostKeyRegistry | null>(null);

/** Register a host view's key handler with the router for as long as the view is mounted. */
export function useHostKeys(handler: HostKeyHandler): void {
  const registry = useContext(HostKeysContext);
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => registry?.register((e) => latest.current(e)), [registry]);
}
