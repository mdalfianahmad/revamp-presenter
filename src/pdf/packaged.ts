/**
 * The PDFs shipped in the installer's resources, by the name the bridge reads them with
 * (`HostBridge.readPackagedPdf`): the one list on this side. Each must also be in
 * `src-tauri/tauri.conf.json` `bundle.resources` and in `BUNDLED_PDFS` in
 * `src-tauri/src/bundled_pdf.rs` (checked by `tests/repo/us-058-hadrah-bundle.test.ts`). Read only.
 *
 * A name that is also a PDF slot is that slot's PDF until another is chosen in Settings (US-058-AC3):
 * to pack one for another slot, add it to these three places.
 */
import type { PdfSlot } from "../config/schema";
import { QASIDAH_PDF } from "../qasidah/source";

export const PACKAGED_PDFS = {
  [QASIDAH_PDF.source]: QASIDAH_PDF.path,
  "hadrah-basaudan": "assets/hadrah/Hadrah_Basaudan.pdf",
} as const;

export type PackagedPdfSource = keyof typeof PACKAGED_PDFS;

/** The packed PDF of a slot, or null when the app ships none for it. */
export function packagedFor(slot: PdfSlot): PackagedPdfSource | null {
  const found = (Object.keys(PACKAGED_PDFS) as PackagedPdfSource[]).find((source) => source === slot);
  return found ?? null;
}
