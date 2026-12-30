import type { SlideSectionRecord } from "../config/schema";

/** What the PDF view and the Settings card need from a PDF renderer (pdf.js in `./pdfjs`). */
export interface PdfDoc {
  pageCount: number;
  /** The PDF's bookmarks (US-058-AC4): each title and the page (1-based) it goes to; [] when it has none. */
  bookmarks(): Promise<SlideSectionRecord[]>;
  /** Page `n` (1-based) size in PDF points. */
  pageSize(n: number): Promise<{ width: number; height: number }>;
  /** Page `n` (1-based) drawn to fit `box` with its aspect ratio kept, as an image data URL. */
  renderImage(n: number, box: { width: number; height: number }): Promise<string>;
  destroy(): void;
}
