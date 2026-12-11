/**
 * Session 24, Alfian's request of 11 December 2026 ("for mawlid ad diya ul lami, after clicking, i
 * want to be able to choose the sections to go to"), in Chromium and WebKit on the production
 * bundle: the Mawlid opened from Resources shows its nine seeded sections above the slide, each
 * goes to its first slide, and the row fits the view at both stated window sizes. The page is
 * served by the bundle's in-memory bridge with 130 slides, the count the sections were read from.
 */
import { test, expect } from "../harness/fixtures";
import { serveContentImages, servePage } from "../harness/pages";
import type { MenuNode, PageNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode } from "../../src/nav/model";
import { HOST_MIN_WINDOW } from "../../src/presenting/limits";
import { CONTENT_IMAGE_HOST } from "../../src/pages/url";

const MAWLID_URL = "https://www.revamp.sg/ad-diya-ul-lami";
const images = Array.from({ length: 130 }, (_, i) => `https://${CONTENT_IMAGE_HOST}/content/v1/x/Slide${i + 1}.PNG`);
const body = JSON.stringify({ mainContent: images.map((u) => `<img src="${u}">`).join(""), collection: { title: "Mawlid" } });
const LABELS = ["Opening Doa", "Muqaddimah", "Quranic Verses", "Fasal 1", "Fasal 2", "Fasal 3", "Fasal 4", "Mahallul Qiyam", "Closing Doa"];
const item = () =>
  ((findNode(seedConfig().resources, RESOURCES_LIST_ID) as MenuNode).children as MenuNode[]).flatMap((s) => s.children).find((n) => (n as PageNode).url === MAWLID_URL) as PageNode;

for (const size of [{ w: 1280, h: 800 }, { w: HOST_MIN_WINDOW.width, h: HOST_MIN_WINDOW.height }]) {
  test(`at ${size.w}x${size.h} the Mawlid shows its sections and each goes to its first slide`, async ({ page }) => {
    await servePage(page, MAWLID_URL, body);
    await serveContentImages(page);
    await page.setViewportSize({ width: size.w, height: size.h });
    await page.goto("/");
    await page.locator('[data-rail-entry="resources"]').click();
    await page.locator(`.outlet [data-view="resources"] .list-row[data-node-id="${item().id}"]`).click();
    const counter = page.locator("[data-slide-counter]");
    await expect(counter).toHaveText("1 / 130");
    const chips = page.locator("[data-slide-sections] [data-slide-section]");
    await expect(chips).toHaveText(LABELS);
    await expect(page.locator('[data-slide-section][aria-current="true"]')).toHaveCount(0);

    await chips.nth(4).click();
    await expect(counter).toHaveText("39 / 130");
    await expect(page.locator("[data-slide-stage] img")).toHaveAttribute("src", images[38]);
    await expect(page.locator('[data-slide-section][aria-current="true"]')).toHaveText(["Fasal 2"]);
    await chips.nth(8).click();
    await expect(counter).toHaveText("107 / 130");
    await page.getByRole("button", { name: "Previous slide" }).click();
    await expect(page.locator('[data-slide-section][aria-current="true"]')).toHaveText(["Mahallul Qiyam"]);

    // Every section button is inside the view, none cut off, and the slide stage is still there.
    const view = (await page.locator(".page-view").boundingBox())!;
    for (const b of await chips.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }))) {
      expect(b.x).toBeGreaterThanOrEqual(view.x);
      expect(b.x + b.width).toBeLessThanOrEqual(view.x + view.width + 0.5);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    const stage = (await page.locator("[data-slide-stage]").boundingBox())!;
    expect(stage.height).toBeGreaterThanOrEqual(160);
    if (process.env.S24_SHOT) await page.screenshot({ path: `${process.env.S24_SHOT}-${size.w}.png` });
  });
}
