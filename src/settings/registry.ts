/**
 * Settings card registry. Extension point created by session 1.
 *
 * APPEND CONVENTION (every later session):
 * - Add one entry per card to `settingsCards`, below the marker line. Never reorder, rename
 *   or remove another session's entry.
 * - `id` is stable and unique; the Settings screen renders cards sorted by `order`
 *   (ties keep registry order) inside an element carrying `data-settings-card="<id>"`.
 * - Suggested orders: display 100, resources 200, pdf 300, offline 400, about 900.
 * - `tab` is one of `SETTINGS_TABS`; a new subject gets a new tab there.
 * - The card component owns its own labels (from config or its own module).
 */
import type { ComponentType } from "react";
import { AboutCard } from "./cards/about/AboutCard";
import { PdfCard } from "./cards/pdf/PdfCard";
import { DisplayCard } from "./cards/display/DisplayCard";
import { ResourcesCard } from "./cards/resources/ResourcesCard";
import { OfflineCard } from "./cards/offline/OfflineCard";
import { TabletsCard } from "./cards/tablets/TabletsCard";
import { WebsiteCard } from "./cards/website/WebsiteCard";
import type { SettingsTab } from "./screen/strings";

export interface SettingsCardDef {
  id: string;
  order: number;
  /** US-063: the Settings tab the card is on. */
  tab: SettingsTab;
  component: ComponentType;
}

export const settingsCards: SettingsCardDef[] = [
  // ---- append settings cards below this line ----
  { id: "display", order: 100, component: DisplayCard, tab: "display" },
  { id: "resources", order: 200, component: ResourcesCard, tab: "links" },
  { id: "about", order: 900, component: AboutCard, tab: "about" },
  // Session 5: slide PDF slots.
  { id: "pdf", order: 300, component: PdfCard, tab: "pdfs" },
  // Session 6: Prepare for offline.
  { id: "offline", order: 400, component: OfflineCard, tab: "website" },
  // Session 28: Tablet displays.
  { id: "tablets", order: 500, component: TabletsCard, tab: "tablets" },
  // US-063: update from the website.
  { id: "website", order: 100, component: WebsiteCard, tab: "website" },
];

export function orderedSettingsCards(tab: SettingsTab): SettingsCardDef[] {
  return settingsCards
    .filter((card) => card.tab === tab)
    .map((card, i) => ({ card, i }))
    .sort((a, b) => a.card.order - b.card.order || a.i - b.i)
    .map(({ card }) => card);
}
