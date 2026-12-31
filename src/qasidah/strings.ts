/**
 * Qasidah view wording (session 17): the one module that owns these labels (CLAUDE.md). The view's
 * title is the rail label from config (`rail.entries`); qasidah names are data
 * (`./qasidah-index.json`, and session 20's `qasidah.added` in config).
 */
export const QASIDAH_STRINGS = {
  hint: "Choose a qasidah to open its slides",
  /** Accessible name of the grid. */
  grid: "Qasidahs",
  /** The PDF view while the bundled PDF opens. */
  loading: "Opening the qasidah slides…",
  /** Session 20 (Alfian's request, 5 December 2026): the search field. */
  search: "Search qasidahs",
  searchPlaceholder: "Search by name, in Latin or Arabic",
  noMatch: "No qasidah matches this search.",
  /** Session 20: adding a qasidah from a PDF (one PDF is one qasidah). */
  add: "Add qasidah",
  addTitle: "Add a qasidah from a PDF",
  addFile: "PDF file",
  addName: "Name (transliteration)",
  addArabic: "Arabic name (optional)",
  addSubmit: "Add",
  adding: "Adding…",
  addCancel: "Cancel",
  /** The tag on a qasidah added in the app. */
  addedTag: "Added",
  /** US-061: the tag on a qasidah whose page is on the website. */
  siteTag: "Website",
  remove: "Remove",
  /** `{name}` is the qasidah's name as stored. */
  removeConfirm: "Remove {name} from the list? Its PDF copy is deleted.",
  removeYes: "Remove",
  removeNo: "Keep",
} as const;
