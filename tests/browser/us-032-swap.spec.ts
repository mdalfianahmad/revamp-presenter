/**
 * Session 34 (Alfian, 25 December 2026) in the production bundle: after Send the live preview is
 * large and the private view is a scrollable, numbered thumbnail list; opening something else or
 * the swap button changes them back.
 */
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { autoPageItem, openReadItem, serveContentImages, servePage } from "../harness/pages";
import { CONTENT_IMAGE_HOST } from "../../src/pages/url";
import { HOST_MIN_WINDOW } from "../../src/presenting/limits";

const images = Array.from({ length: 100 }, (_, i) => `https://${CONTENT_IMAGE_HOST}/content/v1/x/Slide${i + 1}.PNG`);
const body = JSON.stringify({ mainContent: images.map((u) => `<img src="${u}">`).join(""), collection: { title: "Hundred" } });
const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
const overflowX = (page: Page, selector: string) => page.locator(selector).evaluate((el) => el.scrollWidth - el.clientWidth);

async function openSlides(page: Page, size: { width: number; height: number }) {
  const item = autoPageItem();
  await servePage(page, item.url, body);
  await serveContentImages(page);
  await page.setViewportSize(size);
  await page.goto("/");
  await openReadItem(page, item.label);
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 100");
}
const send = (page: Page) => page.locator("[data-send-to-screen] button").click();

for (const size of [{ width: 1280, height: 800 }, { ...HOST_MIN_WINDOW }]) {
  const at = `${size.width}x${size.height}`;

  test(`US-032-AC5: at ${at} Send makes the live preview large, 16:9 and inside the window, beside the small private view`, async ({ page, consoleErrors }) => {
    await openSlides(page, size);
    await send(page);
    await expect(page.locator('[data-main-pane="live"]')).toHaveCount(1);
    await expect.poll(async () => (await box(page, "[data-preview]")).width).toBeGreaterThan(480);
    const preview = await box(page, "[data-preview]");
    const panel = await box(page, "[data-live-panel]");
    const own = await box(page, ".outlet__view");
    expect(Math.abs(((preview.width - 2) * 9) / 16 - (preview.height - 2))).toBeLessThanOrEqual(1);
    expect(preview.width).toBeGreaterThan(own.width);
    expect(panel.x + panel.width).toBeLessThanOrEqual(own.x + 0.5);
    expect(Math.round(own.x + own.width)).toBe(size.width);
    expect(preview.y + preview.height).toBeLessThanOrEqual(size.height);
    for (const s of ["[data-live-swap]", "[data-live-panel-toggle]", "[data-live-position]", "[data-send-to-screen] button"]) {
      const b = await box(page, s);
      expect(b.y + b.height, s).toBeLessThanOrEqual(size.height);
    }
    expect(await overflowX(page, ".outlet__view")).toBe(0);
    expect(await overflowX(page, "html")).toBe(0);
    // Growing and shrinking the window: the preview follows.
    await page.setViewportSize({ width: size.width + 200, height: size.height + 100 });
    await expect.poll(async () => (await box(page, "[data-preview]")).height).toBeGreaterThan(preview.height);
    await page.setViewportSize(size);
    await expect.poll(async () => (await box(page, "[data-preview]")).height).toBe(preview.height);
    expect(consoleErrors).toEqual([]);
  });

  test(`US-032-AC8: at ${at} the small private view lists numbered thumbnails that scroll and load lazily, and choosing one leaves the audience alone until Send`, async ({ page }) => {
    await openSlides(page, size);
    await send(page);
    const strip = page.locator("[data-thumb-strip]");
    await expect(page.locator("[data-thumb-number]")).toHaveCount(100);
    await expect(page.locator("[data-slide-stage]")).toBeHidden();
    const b = await box(page, "[data-thumb-strip]");
    expect(b.height).toBeGreaterThan(200);
    expect(b.y + b.height).toBeLessThanOrEqual(size.height);
    expect(await overflowX(page, "[data-thumb-strip]")).toBe(0);
    const thumb = await box(page, '[data-thumb-index="0"]');
    expect(thumb.height).toBeGreaterThan((thumb.width * 9) / 16);
    await page.waitForTimeout(300);
    expect(await page.locator('[data-thumb-loaded="true"]').count()).toBeLessThan(60);
    await expect(page.locator('[data-thumb-index="99"] img')).toHaveCount(0);
    const before = await snapshot(page);
    await strip.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    const last = page.locator('[data-thumb-index="99"]');
    await expect(last.locator("img")).toBeVisible();
    await expect(last.locator("[data-thumb-number]")).toBeVisible();
    await expect(last.locator("[data-thumb-number]")).toHaveText("100");
    await last.click();
    await expect(page.locator("[data-slide-counter]")).toHaveText("100 / 100");
    expect(await snapshot(page)).toEqual(before);
    await send(page);
    await expect(page.locator("[data-live-position]")).toHaveText("100 / 100");
    await expect(page.locator('[data-main-pane="live"]')).toHaveCount(1);
  });

  test(`US-032-AC6: at ${at} opening another view makes the private view large again`, async ({ page }) => {
    await openSlides(page, size);
    await send(page);
    await page.locator('[data-rail="quran"]').click();
    await expect(page.locator('[data-main-pane="browse"]')).toHaveCount(1);
    expect((await box(page, ".outlet__view")).width).toBeGreaterThanOrEqual(640);
    expect((await box(page, "[data-live-panel]")).x).toBeGreaterThan((await box(page, ".outlet__view")).x);
  });

  test(`US-032-AC7: at ${at} the swap button works both ways, also with the Quran view small, which stays usable`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.locator('[data-rail="quran"]').click();
    await send(page);
    await expect(page.locator('[data-main-pane="live"]')).toHaveCount(1);
    const before = await snapshot(page);
    expect(await overflowX(page, ".outlet__view")).toBe(0);
    await page.locator("[data-send-to-screen] button").scrollIntoViewIfNeeded();
    await expect(page.locator("[data-send-to-screen] button")).toBeInViewport();
    expect((await box(page, "[data-verse-list]")).height).toBeGreaterThanOrEqual(120);
    await page.locator("[data-live-swap]").click();
    await expect(page.locator('[data-main-pane="browse"]')).toHaveCount(1);
    await page.locator("[data-live-swap]").click();
    await expect(page.locator('[data-main-pane="live"]')).toHaveCount(1);
    expect(await snapshot(page)).toEqual(before);
  });
}
