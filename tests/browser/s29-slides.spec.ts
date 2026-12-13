/**
 * S29-slides (owner report, 13 December 2026: "i need to activate offline mode, before the resources
 * page that uses slides work" on the tablet). US-051-AC3 amended 13 December 2026 (Alfian): a slide
 * image address in a `slides` view becomes `/asset/<id>`, and the laptop serves the image.
 *
 * The real tablet page from the worker's own tablet server (session 26's fixture program, which
 * fetches web slide images through the core's `CachedFetcher` with a cache folder of its own, as
 * the app does with its offline cache). The slides "page" is served by a local HTTP server started
 * here (never the internet), and the tablet page's own access to that server is blocked: every
 * request it makes there is aborted and recorded.
 */
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { test, expect, type Tablet } from "../harness/tablet";
import { solidPngDataUrl } from "../harness/png";
import { textView } from "../harness/tablet-views";

const STAGE = { width: 1280, height: 720 };
const COLOURS: [number, number, number][] = [[200, 30, 40], [30, 160, 60], [40, 70, 210], [230, 200, 20]];
const pngBytes = (i: number) => Buffer.from(solidPngDataUrl(320, 180, COLOURS[i]).split(",")[1], "base64");
const id = (url: string) => createHash("sha256").update(url).digest("hex");
const slides = (images: string[], index: number, sources?: string[]) => ({
  audience: "live",
  live: { kind: "slides", title: "Doa", payload: { images, index, ...(sources ? { sources } : {}) } },
  keyboard: "on",
  idleScreen: "revamp",
});

/** A local "slides page" image host: `/slide-<n>.png`, counting what it was asked for. */
async function imageHost() {
  const asked: string[] = [];
  const server: Server = createServer((req, res) => {
    asked.push(req.url ?? "");
    const n = Number(/^\/[^/]+\/slide-(\d)\.png$/.exec(req.url ?? "")?.[1]);
    if (!Number.isInteger(n) || !COLOURS[n]) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "image/png" }).end(pngBytes(n));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, asked, close: () => new Promise<void>((r) => server.close(() => r())) };
}

/** Open the tablet page with its access to `blockedOrigin` cut: such requests are aborted and recorded. */
async function openTablet(page: Page, tablet: Tablet, blockedOrigin: string) {
  const tried: string[] = [];
  await page.route(`${blockedOrigin}/**`, (route) => {
    tried.push(route.request().url());
    return route.abort("blockedbyclient");
  });
  await page.setViewportSize(STAGE);
  await page.goto(tablet.origin + "/");
  return tried;
}

/** The slide image on the tablet now: its path, size and centre colour (or "error"). */
async function slideOnTablet(page: Page) {
  return page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>("[data-remote-stage] img");
    if (!img) return null;
    if (!img.complete) await new Promise((r) => { img.onload = img.onerror = () => r(null); });
    if (!img.naturalWidth) return { src: img.getAttribute("src"), error: true };
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return { src: img.getAttribute("src"), width: img.naturalWidth, rgb: Array.from(ctx.getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)) };
  });
}

test("S29-slides: a slides page's images from the web appear on the tablet from the laptop, with the tablet's own access to that host blocked", async ({ page, tablet }) => {
  const host = await imageHost();
  try {
    const run = `a${test.info().workerIndex}${test.info().project.name}`;
    const urls = COLOURS.map((_, i) => `${host.origin}/${run}/slide-${i}.png`);
    const tried = await openTablet(page, tablet, host.origin);
    for (const index of [1, 2, 0]) {
      await tablet.publish(slides(urls, index), STAGE);
      await expect.poll(async () => (await slideOnTablet(page))?.src, { timeout: 10_000 }).toBe(`/asset/${id(urls[index])}`);
      await expect.poll(() => slideOnTablet(page), { timeout: 10_000 }).toEqual({ src: `/asset/${id(urls[index])}`, width: 320, rgb: COLOURS[index] });
    }
    expect(tried, "the tablet page never asked the image host").toEqual([]);
    await expect(page.locator("[data-slide-failed]")).toHaveCount(0);
    // The laptop fetched each image once, however often a slide was shown.
    const fetched = host.asked.filter((u) => u.startsWith(`/${run}/`));
    expect(new Set(fetched).size).toBe(fetched.length);
  } finally {
    await host.close();
  }
});

test("S29-slides: with the image host gone, slides the laptop saved still appear (its cache, and the copies Prepare for offline sends); one never saved shows the slide placeholder", async ({ page, tablet }) => {
  const host = await imageHost();
  const run = `b${test.info().workerIndex}${test.info().project.name}${test.info().retry}`;
  const urls = COLOURS.map((_, i) => `${host.origin}/${run}/slide-${i}.png`);
  const tried = await openTablet(page, tablet, host.origin);
  // Shown once while the host is up: the laptop fetched and saved slides 0 and 1.
  for (const index of [0, 1]) {
    await tablet.publish(slides(urls.slice(0, 2), index), STAGE);
    await expect.poll(() => slideOnTablet(page), { timeout: 10_000 }).toEqual({ src: `/asset/${id(urls[index])}`, width: 320, rgb: COLOURS[index] });
  }
  await host.close();
  // Another state in between (the server lets go of the deck's images), then the deck again.
  await tablet.publish(textView(), STAGE);
  await expect(page.locator('[data-audience-kind="text"]')).toBeVisible();
  await tablet.publish(slides(urls.slice(0, 2), 1), STAGE);
  await expect.poll(() => slideOnTablet(page), { timeout: 10_000 }).toEqual({ src: `/asset/${id(urls[1])}`, width: 320, rgb: COLOURS[1] });
  // The copies the host sends after Prepare for offline (data URLs) need no fetch at all.
  const saved = COLOURS.map((c) => solidPngDataUrl(320, 180, c));
  await tablet.publish(slides(urls, 3, saved), STAGE);
  await expect.poll(() => slideOnTablet(page), { timeout: 10_000 }).toMatchObject({ width: 320, rgb: COLOURS[3] });
  // Never saved and the host gone: the fetch fails, the tablet shows the slide placeholder.
  await tablet.publish(slides(urls, 2), STAGE);
  await expect(page.locator("[data-slide-failed]")).toBeVisible({ timeout: 30_000 });
  expect(tried, "the tablet page never asked the image host").toEqual([]);
});
