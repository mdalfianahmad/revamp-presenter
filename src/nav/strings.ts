/**
 * Navigation and shell wording that is not resource data. Resource labels and URLs come from
 * config, never from here (CLAUDE.md; US-041-AC8). UI-D8: the rail says "Quran" and "Sunnah".
 */
export const NAV_STRINGS = {
  homeEyebrow: "Choose programme",
  homeHeadingBefore: "What are we running",
  homeHeadingEmphasis: "tonight?",
  back: "Back",
  breadcrumbLabel: "Breadcrumb",
  breadcrumbSeparator: "/",
  railLabel: "Toolbar",
  rail: {
    home: "Home",
    present: "Present",
    black: "Black",
    quran: "Quran",
    sunnah: "Sunnah",
    settings: "Settings",
  },
  views: { quran: "Quran", sunnah: "Sunnah", settings: "Settings", missing: "Item" },
  tags: { slides: "Slides", page: "Page", quran: "Quran", pdf: "Your slides", list: "Itinerary", menu: "Menu" },
  itineraryHint: "Itinerary · tap an item to open it",
  /** Session 19: the Resources list (its title is the list's label from config). */
  resourcesHint: "Tap an item to open it",
  mawlidMissing: "This menu is not in your settings yet. Open Settings, Resource links, and press Restore default list.",
  resourcesMissing: "This list is not in your settings yet. Open Settings, Resource links, and press Restore default list.",
  statusSlotLabel: "Presenting status",
  previewSlotLabel: "Audience preview",
} as const;

export type RailTarget = keyof typeof NAV_STRINGS.rail;
