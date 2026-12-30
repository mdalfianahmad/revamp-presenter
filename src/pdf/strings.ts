/** PDF wording: the one module that owns these labels (CLAUDE.md). */
export const PDF_STRINGS = {
  cardTitle: "Your slide PDFs",
  choose: "Choose…",
  /** Shown for a slot with no PDF (design/Main.dc.html). */
  empty: "[choose .pdf]",
  /** Shown for a slot with no chosen PDF whose PDF is packed with the app (US-058-AC3). */
  packed: "Comes with the app",
  /** A slot's file: `{name}` the original file name, `{date}` the day it was picked. */
  file: "{name} · {date}",
  openSettings: "Open Settings",
  loading: "Opening the PDF…",
  /** Drawn into the audience image of a page that could not be shown (its code is logged). */
  pageFailed: "This page of the PDF could not be shown.",
  /** US-059: the PDFs page. Its title is the rail label from config (`rail.entries`). */
  uploads: {
    hint: "Choose a PDF to open it here, then send it to the screen",
    choose: "Choose a PDF…",
    adding: "Opening…",
    earlier: "Earlier PDFs",
    remove: "Remove",
    keep: "Keep",
    /** `{name}` is the PDF's title. */
    removeConfirm: "Remove {name}? Its copy in the app is deleted.",
  },
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  date: "{d} {month} {y}",
  /**
   * Slot names (US-016-AC1, US-018-AC1), built from the resource tree so a renamed item renames
   * its slot: `{label}` the item's label, `{lower}` the same in lower case, `{parent}` the label
   * of the menu holding it.
   */
  slotLabel: { remind: "{label} slides", "btb-zikir": "{parent} {lower}", "btb-dua": "{parent} {lower}", "hadrah-basaudan": "{label}" },
} as const;
