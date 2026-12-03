/**
 * pdf.js (`pdfjs-dist`, legacy build, PRD 8.5) behind the small `PdfDoc` interface. The library
 * is loaded on first use; its worker is bundled (`?url`), never fetched from a CDN. Contract
 * tests: `tests/contract/us-004-pdf.spec.ts` and `tests/browser/us-017-pdf.spec.ts`.
 */
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { PdfDoc } from "./engine";
import { PDF_IMAGE } from "./limits";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let library: Promise<PdfJs> | null = null;

function load(): Promise<PdfJs> {
  library ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    return pdfjs;
  });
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
