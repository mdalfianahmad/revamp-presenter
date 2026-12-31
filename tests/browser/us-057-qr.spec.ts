// Session 28: US-057 on the production bundle (Chromium and WebKit). The QR code the Tablet displays
// card draws is read back from the pixels of a screenshot (`jsqr`) and compared with the address
// character for character; its size, colours and margin are measured on the same pixels.
import { test, expect } from "../harness/tablet";
import type { Page } from "@playwright/test";
import { decodePng } from "../harness/png";
import { decodeQrPng } from "../harness/qr";
import { textView, settled } from "../harness/tablet-views";

const CARD = '[data-card="tablets"]';

async function turnOn(page: Page) {
  await page.goto("/");
  await page.locator('[data-view="home"]').waitFor();
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="tablets"]').click();
  await page.locator(`${CARD} [data-field="remote-enabled"]`).check();
  await page.locator(`${CARD} svg[data-qr]`).scrollIntoViewIfNeeded();
}

test("US-057-AC1: while running the drawn code decodes to exactly the name address", async ({ page, consoleErrors }) => {
  await turnOn(page);
  await expect(page.locator(`${CARD} [data-address]`).first()).toHaveAttribute("data-address", "http://revamp.local:8317/");
  expect(decodeQrPng(await page.locator(`${CARD} svg[data-qr]`).screenshot())).toBe("http://revamp.local:8317/");
  expect(consoleErrors).toEqual([]);
});

test("US-057-AC2: pressing a listed address makes the drawn code decode to it, and marks it; pressing the name address brings it back", async ({ page }) => {
  await turnOn(page);
  const number = page.locator(`${CARD} [data-address="http://192.168.1.10:8317/"]`);
  await number.click();
  await expect(number).toHaveAttribute("aria-pressed", "true");
  await expect(number.locator("[data-address-shown]")).toBeVisible();
  await expect(page.locator(`${CARD} [data-address="http://revamp.local:8317/"]`)).toHaveAttribute("aria-pressed", "false");
  expect(decodeQrPng(await page.locator(`${CARD} svg[data-qr]`).screenshot())).toBe("http://192.168.1.10:8317/");
  await page.locator(`${CARD} [data-address="http://revamp.local:8317/"]`).click();
  expect(decodeQrPng(await page.locator(`${CARD} svg[data-qr]`).screenshot())).toBe("http://revamp.local:8317/");
});

test("US-057-AC3: drawn in the app with no request; dark on white; at least 240 CSS pixels; a clear margin of at least 4 modules", async ({ page, blocked }) => {
  await page.goto("/");
  await page.locator('[data-view="home"]').waitFor();
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="tablets"]').click();
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.locator(`${CARD} [data-field="remote-enabled"]`).check();
  const qr = page.locator(`${CARD} svg[data-qr]`);
  await qr.scrollIntoViewIfNeeded();
  // Turning on shows new text in the card, which may load a face of the app's own bundled font
  // (seen in WebKit); nothing else is requested, and nothing leaves the machine.
  await page.evaluate(() => document.fonts.ready);
  expect(requests.filter((u) => !/^http:\/\/127\.0\.0\.1:4173\/assets\/[^/]+\.woff2$/.test(u))).toEqual([]);
  // Every code drawn after that (pressing addresses) makes no request at all.
  requests.length = 0;
  for (const url of ["http://192.168.1.10:8317/", "http://revamp.local:8317/"]) {
    await page.locator(`${CARD} [data-address="${url}"]`).click();
    await expect(qr).toHaveAttribute("data-qr", url);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
  expect(requests).toEqual([]);
  expect(blocked).toEqual([]);
  const box = (await qr.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(240);
  expect(box.height).toBeGreaterThanOrEqual(240);
  const shot = decodePng(await qr.screenshot());
  const side = Number((await qr.getAttribute("viewBox"))!.split(" ")[2]);
  const module = shot.width / side;
  // Only black and white pixels (dark on white), and both are there.
  let dark = 0;
  let light = 0;
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      const [r, g, b] = shot.pixel(x, y);
      if (r === 0 && g === 0 && b === 0) dark++;
      else if (r === 255 && g === 255 && b === 255) light++;
    }
  }
  expect(dark + light, "pixels that are neither black nor white").toBeGreaterThan(shot.width * shot.height * 0.98);
  expect(dark).toBeGreaterThan(0);
  // The 4-module band on every side is white.
  const band = Math.floor(4 * module) - 1;
  let inBand = 0;
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      if (x < band || y < band || x >= shot.width - band || y >= shot.height - band) {
        const [r, g, b] = shot.pixel(x, y);
        if (r < 200 || g < 200 || b < 200) inBand++;
      }
    }
  }
  expect(inBand, "dark pixels inside the 4-module margin").toBe(0);
  // And the code starts right after it: on the middle row of the top-left finder pattern the first
  // dark pixel is 4 modules in (the margin is the 4 modules).
  const row = Math.floor(4 * module + 3.5 * module);
  let firstDark = -1;
  for (let x = 0; x < shot.width && firstDark < 0; x++) if (shot.pixel(x, row)[0] === 0) firstDark = x;
  expect(Math.abs(firstDark - 4 * module)).toBeLessThanOrEqual(1);
});

test("US-057-AC3: the code is never on the audience display or a tablet", async ({ page, browser, tablet }) => {
  await turnOn(page);
  await expect(page.locator(`${CARD} svg[data-qr]`)).toBeVisible();
  const audience = await (await browser.newContext()).newPage();
  await audience.goto("/audience.html");
  await audience.locator("[data-audience-root]").waitFor();
  expect(await audience.locator("svg, [data-qr]").count()).toBe(0);
  await audience.context().close();
  const tab = await (await browser.newContext()).newPage();
  await tablet.publish(textView(), { width: 1280, height: 720 });
  await tab.goto(tablet.origin + "/");
  await settled(tab, textView());
  expect(await tab.locator("[data-qr], svg").count()).toBe(0);
  await tab.context().close();
});
