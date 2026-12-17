/**
 * S32-retry (owner report, 17 December 2026: "there was a moment when the slides on the tablet
 * didn't appear ... then after awhile it appeared ... i tried activating those same slides that
 * were missing earlier, and it appeared"). The real tablet page from the worker's own tablet server
 * (session 26's fixture program, real clock). The slide image host (a local server, never the
 * internet) fails the image at first, as a venue's internet or the image site may for a moment;
 * then it answers. The slide must appear on the tablet with no second publish.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test, expect } from "../harness/tablet";
import { solidPngDataUrl } from "../harness/png";

const STAGE = { width: 1280, height: 720 };
const RGB: [number, number, number] = [30, 160, 60];
const png = Buffer.from(solidPngDataUrl(320, 180, RGB).split(",")[1], "base64");

test("S32-retry: a slide that failed on the tablet appears once the image can be fetched, with no second publish", async ({ page, tablet }) => {
  let up = false;
  const asked: string[] = [];
  const server: Server = createServer((req, res) => {
    asked.push(req.url ?? "");
    if (!up) {
      res.writeHead(503).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "image/png" }).end(png);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const run = `r${test.info().workerIndex}${test.info().project.name}${test.info().retry}`;
    const url = `${origin}/${run}/slide.png`;
    await page.setViewportSize(STAGE);
    await page.goto(tablet.origin + "/");
    await tablet.publish({ audience: "live", live: { kind: "slides", title: "Doa", payload: { images: [url], index: 0 } }, keyboard: "on", idleScreen: "revamp" }, STAGE);
    // The laptop's fetch fails: the tablet shows the slide placeholder.
    await expect(page.locator("[data-slide-failed]")).toBeVisible({ timeout: 15_000 });
    // The image host answers again. Nothing more is published.
    up = true;
    await expect(page.locator("[data-slide-failed]")).toHaveCount(0, { timeout: 20_000 });
    const drawn = await page.evaluate(async () => {
      const img = document.querySelector<HTMLImageElement>("[data-remote-stage] img.audience-media");
      if (!img) return null;
      if (!img.complete) await new Promise((r) => { img.onload = img.onerror = () => r(null); });
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return { width: img.naturalWidth, rgb: Array.from(ctx.getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)) };
    });
    expect(drawn).toEqual({ width: 320, rgb: RGB });
    expect(asked.filter((u) => u.startsWith(`/${run}/`)).length).toBeGreaterThanOrEqual(2);
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});
