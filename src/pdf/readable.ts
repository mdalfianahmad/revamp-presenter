/**
 * The US-016-AC3 check, shared by the Settings slot card (session 5) and the Qasidah "Add qasidah"
 * form (session 20): the bytes start with the PDF header and pdf.js opens them with at least one page.
 */
import { openPdf } from "./pdfjs";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

export async function readablePdf(bytes: Uint8Array): Promise<boolean> {
  if (!PDF_MAGIC.every((b, i) => bytes[i] === b)) return false;
  try {
    const doc = await openPdf(bytes);
    const ok = doc.pageCount > 0;
    doc.destroy();
    return ok;
  } catch {
    return false;
  }
}
