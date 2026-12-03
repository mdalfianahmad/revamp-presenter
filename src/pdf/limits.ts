/**
 * PDF page images. Each page is drawn once to fit this box, aspect ratio kept, and that image is
 * what the stage, the thumbnails and the audience (the `pages` of a `pdf` payload) show.
 * 1280x720 JPEG keeps a 100-page payload to a few megabytes (NOTES "Decisions for Alfian").
 */
export const PDF_IMAGE = { box: { width: 1280, height: 720 }, type: "image/jpeg", quality: 0.85 } as const;

/** The file picker's filter; the OS dialog honouring it is a manual check (docs/MANUAL-CHECKS.md). */
export const PDF_ACCEPT = ".pdf,application/pdf";
