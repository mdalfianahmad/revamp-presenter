/** Labels of the "Resource links" card. The node labels and URLs come from config. */
export const RESOURCE_STRINGS = {
  title: "Resource links",
  subtitle: "edit if revamp.sg moves a page",
  label: "Name",
  url: "Link",
  surah: "Surah number",
  restore: "Restore default list",
  confirmTitle: "Replace every name and link with the defaults? Other settings stay as they are.",
  confirmYes: "Restore",
  confirmNo: "Cancel",
  readOnly: "These settings are read-only because they were made by a newer version.",
} as const;

/** Indent per tree level in the list, in pixels. */
export const INDENT_PX = 22;
