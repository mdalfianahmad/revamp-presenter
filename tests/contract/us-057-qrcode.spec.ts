/**
 * Contract (US-004-AC6 rule), session 28: `qrcode-generator`, through the app's own QR module
 * (`src/settings/cards/tablets/qr.ts`), drawn as an SVG in a production build in both engines
 * with the network blocked, decodes (from the screenshot's pixels, `jsqr`) to exactly the text it
 * was given. Used by the Tablet displays card (US-057). No request leaves the page.
 *
 * The check can fail: the same page with the code's finder patterns wiped decodes to nothing.
 */
import { test, expect } from "../harness/fixtures";
import { decodeQrPng } from "../harness/qr";
import { CONTRACT_ORIGIN } from "./origins";

const TEXTS = [
  "http://revamp.local:8317/",
  "http://192.168.1.10:8317/",
  "http://abcdefghijklmnopqrstuvwxyz-12345.local:65535/",
  "http://10.0.0.5:1024/",
];

for (const text of TEXTS) {
  test(`US-057-AC3: qrcode-generator draws ${text} in the app and it decodes to the same text, with no request (contract)`, async ({ page, blocked, consoleErrors }) => {
    const requests: string[] = [];
    await page.goto(`${CONTRACT_ORIGIN}/qr.html?text=${encodeURIComponent(text)}`);
    page.on("request", (r) => requests.push(r.url()));
    await expect(page.locator("#status")).toHaveAttribute("data-status", "drawn");
    const read = decodeQrPng(await page.locator("#qr").screenshot());
    expect(read).toBe(text);
    expect(requests).toEqual([]);
    expect(blocked).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

test("US-057-AC3: the QR contract can fail: with the finder patterns wiped nothing decodes", async ({ page }) => {
  await page.goto(`${CONTRACT_ORIGIN}/qr.html?text=${encodeURIComponent(TEXTS[0])}&wipe=1`);
  await expect(page.locator("#status")).toHaveAttribute("data-status", "drawn");
  expect(decodeQrPng(await page.locator("#qr").screenshot())).toBeNull();
});
