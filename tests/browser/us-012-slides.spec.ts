/**
 * US-012-AC6 in Chromium and WebKit, on the production bundle: with 100 slides, thumbnails
 * outside the visible strip are not loaded until they are scrolled into view.
 */
import { test, expect } from "../harness/fixtures";
import { autoPageItem, openReadItem, serveContentImages, servePage } from "../harness/pages";
import { CONTENT_IMAGE_HOST } from "../../src/pages/url";

const images = Array.from({ length: 100 }, (_, i) => `https://${CONTENT_IMAGE_HOST}/content/v1/x/Slide${i + 1}.PNG`);
const body = JSON.stringify({ mainContent: images.map((u) => `<img src="${u}">`).join(""), collection: { title: "Hundred" } });

test("US-012-AC6: with 100 slides, thumbnails outside the visible strip are not loaded until scrolled into view", async ({ page, consoleErrors }) => {
  const item = autoPageItem();
  await servePage(page, item.url, body);
  const requested = await serveContentImages(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await openReadItem(page, item.label);
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 100");
  await expect(page.locator("[data-thumb]")).toHaveCount(100);
  await page.waitForTimeout(500);
  const loaded = () => page.locator('[data-thumb-loaded="true"]').count();
  const first = await loaded();
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(30);
  expect(requested).not.toContain(images[99]);
  expect(new Set(requested).size).toBeLessThan(31);
  // Scroll the strip to its end: the last thumbnails load then.
  await page.locator("[data-thumb-strip]").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await expect(page.locator('[data-thumb-index="99"] [data-thumb-loaded="true"]')).toHaveCount(1);
  await expect.poll(() => requested.includes(images[99])).toBe(true);
  expect(await loaded()).toBeLessThan(70);
  expect(consoleErrors).toEqual([]);
});

test("US-012-AC1: the slides view shows the slide image, counter, buttons and strip in the bundle", async ({ page }) => {
  const item = autoPageItem();
  await servePage(page, item.url, body);
  await serveContentImages(page);
  await page.goto("/");
  await openReadItem(page, item.label);
  await expect(page.locator("[data-slide-stage] img")).toHaveAttribute("src", images[0]);
  await expect.poll(() => page.locator("[data-slide-stage] img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(160);
  await page.getByRole("button", { name: "Next slide" }).click();
  await expect(page.locator("[data-slide-counter]")).toHaveText("2 / 100");
});
