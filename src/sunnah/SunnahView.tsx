/**
 * The Sunnah view (US-037, US-038, UI-D5): sunnah.com in a separate native web surface drawn over
 * this view's area of the host window (SPIKES.md (b); `src-tauri/src/sunnah.rs`). Since session 17
 * the view's body is the shared embedded-site view (`src/embed/EmbedView.tsx`); this file is the
 * Sunnah profile: config `sunnah.*`, codes SUNNAH-NAV / SUNNAH-OFFLINE / SUNNAH-LOAD, its wording
 * and its 20 s limit. Its DOM (`data-sunnah-*`, `sunnah-view__*`) is what it was in session 8.
 */
import { EmbedView, type EmbedProfile, type EmbedPhase } from "../embed/EmbedView";
import { SUNNAH_LOAD_LIMIT_MS } from "./limits";
import { SUNNAH_STRINGS } from "./strings";

export type SunnahPhase = EmbedPhase;

export const SUNNAH_PROFILE: EmbedProfile = {
  name: "sunnah",
  site: (config) => config.sunnah,
  codes: { nav: "SUNNAH-NAV", offline: "SUNNAH-OFFLINE", load: "SUNNAH-LOAD" },
  strings: SUNNAH_STRINGS,
  loadLimitMs: SUNNAH_LOAD_LIMIT_MS,
};

export function SunnahView() {
  return <EmbedView profile={SUNNAH_PROFILE} />;
}
