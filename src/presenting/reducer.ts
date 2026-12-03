/**
 * Presenting state: one pure reducer (CLAUDE.md), the single source of truth for what the
 * room sees (PRD "Presenting state"). No React, no bridge, no clock.
 *
 * Send copies the content: the live payload is a snapshot, so later changes in a host view
 * cannot reach the audience. Anything that is not one of the five content kinds is refused.
 */
import type { PresentingState } from "./types";
import { isLiveContent, isPresentingState } from "./validate";

export const INITIAL_PRESENTING: PresentingState = Object.freeze({ audience: "idle", live: null, keyboard: "on" }) as PresentingState;

export type PresentingAction =
  /** `screenAvailable`: an audience window can exist (US-028-AC8). */
  | { type: "send"; content: unknown; screenAvailable: boolean }
  /** Adopt a state read back from the bridge when the host page loads. */
  | { type: "restore"; state: unknown };

export function presentingReducer(state: PresentingState, action: PresentingAction): PresentingState {
  switch (action.type) {
    case "send":
      if (!action.screenAvailable || !isLiveContent(action.content)) return state;
      return { audience: "live", live: structuredClone(action.content), keyboard: "on" };
    case "restore":
      if (!isPresentingState(action.state)) return state;
      return { audience: action.state.audience, live: action.state.live ? structuredClone(action.state.live) : null, keyboard: action.state.keyboard };
    default:
      return state;
  }
}
