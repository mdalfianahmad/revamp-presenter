/**
 * The bundled Qasidah PDF (session 17, Alfian's request of 4 December 2026): the one module that
 * names it. Revamp's own material, shipped in the installer's resources
 * (`src-tauri/tauri.conf.json` `bundle.resources`, same path) and read through the bridge
 * (`HostBridge.readPackagedPdf`). Read only: the app never writes or re-encodes it; its sha256 is
 * recorded next to it in `assets/qasidah/` and in `./qasidah-index.json`.
 */
export const QASIDAH_PDF = {
  /** The bundled-source identifier a `pdf` payload carries instead of a slot. */
  source: "qasidah",
  path: "assets/qasidah/Mawlid_Recharge_Revamp_MASTER_updated_05.06.26.pdf",
} as const;

export type BundledPdfSource = typeof QASIDAH_PDF.source;
