/**
 * pdf.js (`pdfjs-dist`, legacy build, PRD 8.5) behind the small `PdfDoc` interface. The library
 * is loaded on first use; its worker is bundled (`?url`), never fetched from a CDN. Contract
 * tests: `tests/contract/us-004-pdf.spec.ts` and `tests/browser/us-017-pdf.spec.ts`.
 */
import type { SlideSectionRecord } from "../config/schema";
import type { PdfDoc } from "./engine";
import { PDF_IMAGE } from "./limits";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let library: Promise<PdfJs> | null = null;

function load(): Promise<PdfJs> {
  library ??= import("./pdfjs-lib").then((lib) => lib.pdfjs);
  return library;
}

/** Open PDF bytes. Rejects when pdf.js cannot read them. */
export async function openPdf(bytes: Uint8Array): Promise<PdfDoc> {
  const pdfjs = await load();
  // pdf.js takes ownership of the buffer it is given: pass a copy.
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  return {
    pageCount: doc.numPages,
    async bookmarks() {
      let entries = (await doc.getOutline()) ?? [];
      // A lone top bookmark is the document's title: its children are the sections.
      if (entries.length === 1 && entries[0].items.length > 0) entries = entries[0].items;
      const out: SlideSectionRecord[] = [];
      for (const { title, dest } of entries) {
        try {
          const target = typeof dest === "string" ? await doc.getDestination(dest) : dest;
          const page: unknown = target?.[0];
          if (page === undefined || page === null) continue;
          out.push({ label: title, slide: (typeof page === "number" ? page : await doc.getPageIndex(page as Parameters<typeof doc.getPageIndex>[0])) + 1 });
        } catch {
          // A bookmark whose page does not exist is left out; the others stay.
        }
      }
      return out;
    },
    async pageSize(n) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      return { width, height };
    },
    async renderImage(n, box) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(box.width / base.width, box.height / base.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvas, viewport }).promise;
      const url = canvas.toDataURL(PDF_IMAGE.type, PDF_IMAGE.quality);
      page.cleanup();
      return url;
    },
    destroy() {
      void task.destroy();
    },
  };
}
