// Stand-in for `src/pdf/pdfjs.ts` in jsdom (no canvas there). Real pdf.js is exercised in
// Chromium and WebKit by tests/browser/us-017-pdf.spec.ts. A fake PDF is the text
// "%PDF-fake pages=N w=W h=H fail=K" (fail: a page whose render rejects; 0 for none).
import type { SlideSectionRecord } from "../../../src/config/schema";
import type { PdfDoc } from "../../../src/pdf/engine";

export const opened: number[] = [];
export const rendered: number[] = [];

export function fakePdf(pages: number, options: { w?: number; h?: number; fail?: number; outline?: SlideSectionRecord[] } = {}): Uint8Array {
  return new TextEncoder().encode(`%PDF-fake pages=${pages} w=${options.w ?? 960} h=${options.h ?? 540} fail=${options.fail ?? 0}\n${options.outline ? `outline=${JSON.stringify(options.outline)}\n` : ""}%%EOF\n`);
}

export const fakePageImage = (n: number) => `data:image/png;base64,UEFHRS${n}`;

export async function openPdf(bytes: Uint8Array): Promise<PdfDoc> {
  const text = new TextDecoder().decode(bytes);
  const m = /^%PDF-fake pages=(\d+) w=(\d+) h=(\d+) fail=(\d+)/.exec(text);
  if (!m) throw new Error("InvalidPDFException: Invalid PDF structure.");
  const [pages, w, h, fail] = m.slice(1).map(Number);
  opened.push(pages);
  return {
    pageCount: pages,
    async bookmarks() {
      return JSON.parse(/^outline=(.*)$/m.exec(text)?.[1] ?? "[]") as SlideSectionRecord[];
    },
    async pageSize() {
      return { width: w, height: h };
    },
    async renderImage(n) {
      if (n === fail) throw new Error(`page ${n} failed`);
      rendered.push(n);
      return fakePageImage(n);
    },
    destroy() {},
  };
}
