/** Page images of an open PDF, each drawn once and shared by the stage, thumbnails and Send. */
import type { PdfDoc } from "./engine";
import { PDF_IMAGE } from "./limits";

export interface PageImages {
  /** Page `n` (1-based); rejects when that page cannot be drawn. */
  get(n: number): Promise<string>;
}

export function pageImages(doc: PdfDoc): PageImages {
  const cache = new Map<number, Promise<string>>();
  // One page at a time: pdf.js shares one worker, and drawing in order keeps memory flat.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    get(n) {
      let image = cache.get(n);
      if (!image) {
        image = queue.then(() => doc.renderImage(n, PDF_IMAGE.box));
        queue = image.catch(() => undefined);
        cache.set(n, image);
      }
      return image;
    },
  };
}

/** What the audience shows for a page that could not be drawn: its sentence on black. */
export function failedPageImage(message: string): string {
  const { width, height } = PDF_IMAGE.box;
  const text = message.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#000"/><text x="50%" y="50%" fill="#bbb" font-family="sans-serif" font-size="28" text-anchor="middle">${text}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
