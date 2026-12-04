/**
 * Contract (US-004-AC6 rule), session 11: `<img src="data:image/...;base64,...">` made by
 * `bytesToDataUrl` (`src/offline/images.ts`) from cached slide bytes decodes in both engines on
 * the audience page under the app's Content-Security-Policy (`img-src ... data:`), with the
 * network blocked. Used by the audience renderer for slides the offline cache holds
 * (US-043-AC5 on the audience window). PNG, JPEG and WebP are the types the slide host serves.
 *
 * The check can fail: the same image on a page whose policy leaves `data:` out reports "error".
 */
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { bytesToDataUrl } from "../../src/offline/images";

/** 16x16 solid rgb(30, 140, 220) images (PNG, JPEG quality 95, lossless WebP). */
const FIXTURES: Record<string, string> = {
  "image/png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGUlEQVR4nGOU67nDQApgIkn1qIZRDUNKAwDa4gGmR0qmWAAAAABJRU5ErkJggg==",
  "image/jpeg":
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDj6KKK/uw/gc//2Q==",
  "image/webp": "UklGRh4AAABXRUJQVlA4TBEAAAAvD8ADAAdQxnqUu/+BiOh/AAA=",
};
const RGB = [30, 140, 220];

/** Show `src` in an <img> on the current page; its size and centre pixel, or "error". */
function show(page: Page, src: string) {
  return page.evaluate(async (s) => {
    const img = document.createElement("img");
    document.body.appendChild(img);
    const outcome = await new Promise<string>((resolve) => {
      img.onload = () => resolve("load");
      img.onerror = () => resolve("error");
      img.src = s;
    });
    if (outcome === "error") return "error";
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return { width: img.naturalWidth, height: img.naturalHeight, rgb: Array.from(ctx.getImageData(8, 8, 1, 1).data.slice(0, 3)) };
  }, src);
}

for (const [type, base64] of Object.entries(FIXTURES)) {
  test(`US-043-AC5: audience window: a ${type} data URL made from cached bytes decodes on the audience page under the app CSP (contract)`, async ({ page, blocked, consoleErrors }) => {
    await page.goto("/audience.html");
    const src = bytesToDataUrl(type, new Uint8Array(Buffer.from(base64, "base64")));
    expect(src).toBe(`data:${type};base64,${base64}`);
    const r = await show(page, src!);
    expect(r).not.toBe("error");
    const { width, height, rgb } = r as { width: number; height: number; rgb: number[] };
    expect([width, height]).toEqual([16, 16]);
    rgb.forEach((v, i) => expect(Math.abs(v - RGB[i]), `channel ${i} of ${rgb}`).toBeLessThanOrEqual(3));
    expect(blocked).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

test("US-043-AC5: audience window: the data-image check fails on a page whose policy leaves data: out (contract can fail)", async ({ page }) => {
  await page.route("**/no-data-images.html", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", headers: { "Content-Security-Policy": "img-src 'self'" }, body: "<!doctype html><title>x</title><body></body>" }),
  );
  await page.goto("/no-data-images.html");
  const src = bytesToDataUrl("image/png", new Uint8Array(Buffer.from(FIXTURES["image/png"], "base64")));
  expect(await show(page, src!)).toBe("error");
});
