/**
 * The Resources view (session 17, Alfian's request of 4 December 2026): the revamp.sg resources
 * page in the same embedded surface as the Sunnah view (`./EmbedView.tsx`), from config
 * `resourcesSite` (url, hideSelectors, allowedHosts), with its own codes RESOURCES-NAV,
 * RESOURCES-OFFLINE and RESOURCES-LOAD.
 */
import { EmbedView, type EmbedProfile } from "./EmbedView";
import { RESOURCES_LOAD_LIMIT_MS } from "./limits";
import { RESOURCES_STRINGS } from "./strings";

export const RESOURCES_PROFILE: EmbedProfile = {
  name: "resources",
  site: (config) => config.resourcesSite,
  codes: { nav: "RESOURCES-NAV", offline: "RESOURCES-OFFLINE", load: "RESOURCES-LOAD" },
  strings: RESOURCES_STRINGS,
  loadLimitMs: RESOURCES_LOAD_LIMIT_MS,
};

export function ResourcesView() {
  return <EmbedView profile={RESOURCES_PROFILE} />;
}
