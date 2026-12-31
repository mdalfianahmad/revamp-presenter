/** The Settings tabs (US-063-AC1), in order; the first is the one Settings opens on. */
export const SETTINGS_TABS = [
  { id: "display", label: "Display" },
  { id: "tablets", label: "Tablets" },
  { id: "pdfs", label: "Slide PDFs" },
  { id: "links", label: "Resource links" },
  { id: "website", label: "Website" },
  { id: "about", label: "About" },
] as const;

export const SETTINGS_STRINGS = { tabs: "Settings pages" } as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];

/** US-063-AC5: the tab where slide PDFs are chosen. */
export const PDF_SETTINGS_TAB: SettingsTab = "pdfs";
