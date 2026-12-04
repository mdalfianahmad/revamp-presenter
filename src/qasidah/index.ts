/**
 * The Qasidah list and the PDF's outline sections (session 17), read from the generated data file
 * `./qasidah-index.json` (`scripts/gen_qasidah_index.py`, checked against the PDF by
 * `tests/repo/s17-qasidah-index.test.ts`). Names are shown exactly as stored (PRD "Text rule").
 */
import data from "./qasidah-index.json";

export interface QasidahEntry {
  id: string;
  /** From the PDF's outline, exactly as stored. */
  transliteration: string;
  /** From the title page's text layer, exactly as extracted; null when the page has no Arabic text. */
  arabic: string | null;
  /** First page in the PDF (1-based), the target of its link on the index pages. */
  startPage: number;
  /** Last page of its outline section. */
  endPage: number;
  /** "outline" for a section no index page links, added by name (Alfian, 4 December 2026); listed last. */
  addedFrom?: "outline";
}

export interface PdfSection {
  title: string;
  startPage: number;
  endPage: number;
}

/** Every qasidah the PDF's index pages link to, in index order, then the named outline additions. */
export const QASIDAHS: readonly QasidahEntry[] = data.entries as QasidahEntry[];

/** Every top-level outline section of the PDF, in page order, covering every page once. */
export const PDF_SECTIONS: readonly PdfSection[] = data.sections;

/** The outline section holding `page` (1-based); the whole PDF is covered, so there is always one. */
export function sectionAt(page: number): PdfSection {
  let found = PDF_SECTIONS[0];
  for (const s of PDF_SECTIONS) if (s.startPage <= page) found = s;
  return found;
}

export function findQasidah(id: string): QasidahEntry | undefined {
  return QASIDAHS.find((q) => q.id === id);
}
