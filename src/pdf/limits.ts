/**
 * PDF page images. Each page is drawn once to fit this box, aspect ratio kept, and that image is
 * what the stage, the thumbnails and the audience (the `pages` of a `pdf` payload) show.
 * 1280x720 JPEG keeps a page to 100 to 300 KB (NOTES "Decisions for Alfian"). Every page crosses to the
 * audience and the tablet server once, at Send; a page turn carries none (S33-lag, `src/platform/step.ts`).
 */
export const PDF_IMAGE = { box: { width: 1280, height: 720 }, type: "image/jpeg", quality: 0.85 } as const;

/** Bookmarks shown as section buttons (US-058-AC4). More than this is one bookmark a slide, not sections. */
export const PDF_SECTIONS = { min: 2, max: 40 } as const;

/** The file picker's filter; the OS dialog honouring it is a manual check (docs/MANUAL-CHECKS.md). */
export const PDF_ACCEPT = ".pdf,application/pdf";
