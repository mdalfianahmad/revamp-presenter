// S29-qr (Alfian's request, 13 December 2026: "maybe allow the qr to be 'presented' so its easier
// for the tablets to connect"). On the production bundle (Chromium and WebKit), in-memory bridge:
// "Show on screen" in the Tablet displays card presents the QR code of the chosen address through
// the normal Send; the picture the audience is given (drawn by the host's live preview with the
// audience renderer, from the same published view) decodes, from its own PNG pixels, to that
// address character for character. Stop takes it off.
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { decodePng } from "../harness/png";
import { decodeQrPixels } from "../harness/qr";

const CARD = '[data-card="tablets"]';

async function settings(page: Page) {
  await page.goto("/");
  await page.locator('[data-view="home"]').waitFor();
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="tablets"]').click();
  await page.locator(CARD).scrollIntoViewIfNeeded();
}

/** The image the audience is given now (its data URL), read from the live preview, or null. */
const presentedImage = (page: Page) => page.evaluate(() => document.querySelector<HTMLImageElement>('[data-preview] [data-audience-kind="image"] img')?.getAttribute("src") ?? null);

function decoded(dataUrl: string) {
  const png = decodePng(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  return decodeQrPixels(png.width, png.height, (x, y) => png.pixel(x, y));
}

test("S29-qr: US-057-AC3: Show on screen presents the code of the chosen address; it decodes to that address character for character; Stop takes it off", async ({ page, consoleErrors }) => {
  await settings(page);
  await page.locator(`${CARD} [data-field="remote-enabled"]`).check();
  const show = page.locator(`${CARD} [data-qr-show]`);
  await expect(show).toBeEnabled();
  await expect(show).toHaveText("Show on screen");
  await show.click();
  await expect.poll(() => presentedImage(page)).toMatch(/^data:image\/png;base64,/);
  expect(decoded((await presentedImage(page))!)).toBe("http://revamp.local:8317/");
  // Another address chosen, shown again: that address.
  await page.locator(`${CARD} [data-address="http://192.168.1.10:8317/"]`).click();
  await show.click();
  await expect.poll(async () => decoded((await presentedImage(page)) ?? "data:,")).toBe("http://192.168.1.10:8317/");
  // Stop (the control bar's, as for any live content) takes it off.
  await page.locator("[data-control-bar]").getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => presentedImage(page)).toBeNull();
  await expect(page.locator('[data-preview] [data-audience-screen="idle"]')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("S29-qr: with tablet displays off there is no address, and Show on screen cannot be pressed", async ({ page }) => {
  await settings(page);
  await expect(page.locator(`${CARD} [data-field="remote-enabled"]`)).not.toBeChecked();
  await expect(page.locator(`${CARD} [data-qr-show]`)).toHaveCount(0);
  expect(await presentedImage(page)).toBeNull();
});
