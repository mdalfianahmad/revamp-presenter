/** The Settings tabs (US-063), in order; the first is the one Settings opens on. */
export const SETTINGS_TABS = [
  { id: "general", label: "General" },
  { id: "website", label: "Website" },
] as const;

export const SETTINGS_STRINGS = { tabs: "Settings pages" } as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];
