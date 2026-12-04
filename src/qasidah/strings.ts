/**
 * Qasidah view wording (session 17): the one module that owns these labels (CLAUDE.md). The view's
 * title is the rail label from config (`rail.entries`); qasidah names are data
 * (`./qasidah-index.json`).
 */
export const QASIDAH_STRINGS = {
  hint: "Choose a qasidah to open its slides",
  /** Accessible name of the grid. */
  grid: "Qasidahs",
  /** The PDF view while the bundled PDF opens. */
  loading: "Opening the qasidah slides…",
} as const;
