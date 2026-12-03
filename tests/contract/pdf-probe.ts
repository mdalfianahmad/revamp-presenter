import type { Page } from "@playwright/test";

/** Count of canvas pixels that are not white, and the canvas size. */
export async function inkedPixels(page: Page) {
  return page.locator("canvas#pdf").evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext("2d");
    if (!ctx || c.width === 0 || c.height === 0) return { width: c.width, height: c.height, inked: 0 };
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let inked = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200)) inked++;
    return { width: c.width, height: c.height, inked };
  });
}
