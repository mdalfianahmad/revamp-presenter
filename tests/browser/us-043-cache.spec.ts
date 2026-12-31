/**
 * US-043-AC5 in Chromium and WebKit, on the production bundle: after "Prepare for offline", with the
 * network blocked, all 9 slides of the fixture page display, each from a blob made from the cache
 * (the page's Content-Security-Policy allows `blob:` images), and nothing asks the website for an image.
 */
import { readFileSync } from "node:fs";
import { test, expect } from "../harness/fixtures";
import { autoPageItem, openReadItem } from "../harness/pages";
import { solidPngDataUrl } from "../harness/png";
import { jsonUrl, CONTENT_IMAGE_HOST } from "../../src/pages/url";

const DOA_JSON = readFileSync("tests/fixtures/revamp/doa-before-studying.format-json.json", "utf8");

/** The fixture page's slide image URLs: the distinct `src` addresses on the content image host, in page order. */
function slideUrls(): string[] {
  const { mainContent } = JSON.parse(DOA_JSON) as { mainContent: string };
  const found = [...mainContent.matchAll(/\ssrc="(https:\/\/images\.squarespace-cdn\.com\/[^"]+)"/g)].map((m) => m[1]);
  return [...new Set(found)];
}

/** Slide `i` is a different solid colour, so a test can tell which slide it is looking at. */
const colour = (i: number): [number, number, number] => [20 + i * 25, 90, 200 - i * 20];

test("US-043-AC5: with the network blocked and a prepared cache, all 9 slides display from the cache in both engines", async ({ page, blocked, consoleErrors }) => {
  const item = autoPageItem();
  const urls = slideUrls();
  expect(urls).toHaveLength(9);
  const images = Object.fromEntries(urls.map((u, i) => [u, { contentType: "image/png", base64: solidPngDataUrl(160, 90, colour(i)).split(",")[1] }]));
  const pages = { [jsonUrl(item.url)]: { status: 200, contentType: "application/json;charset=utf-8", body: DOA_JSON } };
  await page.addInitScript(
    ({ pages: p, images: im }) => {
      const w = window as unknown as Record<string, unknown>;
      w.__REVAMP_MEMORY_PAGES__ = p;
      w.__REVAMP_MEMORY_IMAGES__ = im;
    },
    { pages, images },
  );
  // Any request for a slide image that reaches the network is recorded and refused.
  const imageRequests: string[] = [];
  await page.route(`https://${CONTENT_IMAGE_HOST}/**`, (route) => {
    imageRequests.push(route.request().url());
    return route.abort("blockedbyclient");
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="website"]').click();
  await page.locator("[data-offline-prepare]").click();
  await expect(page.locator("[data-offline-summary]")).toBeVisible();
  await expect(page.locator('[data-offline-summary] [data-item-status="saved"]')).not.toHaveCount(0);
  await expect(page.locator("[data-offline-last]")).toContainText("9 images");

  // The network is gone: the website answers nothing from now on.
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__REVAMP_MEMORY_PAGES__ = {};
    w.__REVAMP_MEMORY_IMAGES__ = {};
  });
  await page.locator('[data-rail="home"]').click();
  await openReadItem(page, item.label);
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 9");
  await expect(page.locator("[data-saved-copy]")).toContainText("Saved copy from");

  for (let i = 0; i < 9; i++) {
    await expect(page.locator("[data-slide-counter]")).toHaveText(`${i + 1} / 9`);
    const stage = page.locator("[data-slide-stage] img");
    await expect(stage).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => stage.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(160);
    // The picture on the stage is this slide's own colour: it came from this slide's cached bytes.
    const pixel = await stage.evaluate((el: HTMLImageElement) => {
      const canvas = document.createElement("canvas");
      canvas.width = el.naturalWidth;
      canvas.height = el.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(el, 0, 0);
      return Array.from(ctx.getImageData(10, 10, 1, 1).data.slice(0, 3));
    });
    expect(pixel).toEqual(colour(i));
    if (i < 8) await page.getByRole("button", { name: "Next slide" }).click();
  }
  expect(imageRequests).toEqual([]);
  expect(blocked.filter((u) => u.includes(CONTENT_IMAGE_HOST))).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
