// Session 23 (Alfian's request of 10 December 2026): the live preview panel shows a slide counter
// and a hint about the arrow keys under its preview. Production bundle, Chromium and WebKit, at
// the two stated window sizes of the panel (tests/browser/us-032-live-panel.spec.ts).
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { solidPngDataUrl } from "../harness/png";
import { HOST_MIN_WINDOW } from "../../src/presenting/limits";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";

const slides = {
  audience: "live",
  live: { kind: "slides", title: "Fixture slides", payload: { images: [solidPngDataUrl(160, 90, [20, 90, 200]), solidPngDataUrl(160, 90, [200, 60, 30]), solidPngDataUrl(160, 90, [30, 160, 60])], index: 0 } },
  keyboard: "on",
  idleScreen: "revamp",
};
const text = { audience: "live", live: { kind: "text", title: "Fixture text", payload: { html: "<p>Fixture line</p>", zoom: 160, scroll: 0 } }, keyboard: "on", idleScreen: "revamp" };

async function open(page: Page, w: number, h: number, seed: unknown) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, seed);
  await page.goto("/");
  await page.locator("[data-live-panel] [data-preview]").waitFor();
}

for (const size of [{ w: 1280, h: 800 }, { w: HOST_MIN_WINDOW.width, h: HOST_MIN_WINDOW.height }]) {
  test(`at ${size.w}x${size.h} the counter and the hint sit under the preview, inside the panel, and the counter follows the arrow keys`, async ({ page }) => {
    await open(page, size.w, size.h, slides);
    const counter = page.locator("[data-live-panel] [data-live-position]");
    const hint = page.locator("[data-live-panel] [data-live-hint]");
    await expect(counter).toHaveText("1 / 3");
    await expect(hint).toHaveText(PRESENTING_STRINGS.panel.hintPaged);
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    const [panel, preview, c, h] = [await box("[data-live-panel]"), await box("[data-live-panel] [data-preview]"), (await counter.boundingBox())!, (await hint.boundingBox())!];
    for (const b of [c, h]) {
      expect(b.y).toBeGreaterThanOrEqual(preview.y + preview.height);
      expect(b.x).toBeGreaterThanOrEqual(panel.x);
      expect(b.x + b.width).toBeLessThanOrEqual(panel.x + panel.width);
      expect(b.y + b.height).toBeLessThanOrEqual(panel.y + panel.height);
    }
    // The panel does not scroll sideways because of them.
    expect(await page.locator("[data-live-panel]").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("2 / 3");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("3 / 3");
    await page.keyboard.press("ArrowLeft");
    await expect(counter).toHaveText("2 / 3");
    if (process.env.S23_SHOT) await page.screenshot({ path: `${process.env.S23_SHOT}-${size.w}.png` });
  });
}

test("live text shows the scroll hint and no counter", async ({ page }) => {
  await open(page, 1280, 800, text);
  await expect(page.locator("[data-live-panel] [data-live-hint]")).toHaveText(PRESENTING_STRINGS.panel.hintScroll);
  await expect(page.locator("[data-live-panel] [data-live-position]")).toHaveCount(0);
});
