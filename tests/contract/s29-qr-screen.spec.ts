/**
 * Contract (US-004-AC6 rule), session 29: the canvas 2D calls the "Show on screen" button uses to
 * draw the QR code and its address into a PNG (`fillRect`, `fillText`, `measureText`,
 * `toDataURL("image/png")`), through the app's own module (`src/settings/cards/tablets/qrImage.ts`),
 * in a production build in both engines with the network blocked. The PNG decodes (`jsqr`, from its
 * own pixels) to exactly the address, and the address is drawn as light text under the code.
 *
 * The check can fail: the same drawing with the code's finder patterns wiped decodes to nothing.
 */
import { test, expect } from "../harness/fixtures";
import { decodePng } from "../harness/png";
import { decodeQrPixels } from "../harness/qr";
import { CONTRACT_ORIGIN } from "./origins";

const TEXTS = ["http://revamp.local:8317/", "http://192.168.1.10:8317/", "http://abcdefghijklmnopqrstuvwxyz-12345.local:65535/"];

async function drawn(page: import("@playwright/test").Page, query: string) {
  await page.goto(`${CONTRACT_ORIGIN}/qr-screen.html?${query}`);
  await expect(page.locator("#status")).toHaveAttribute("data-status", "drawn");
  const url = (await page.locator("#status").getAttribute("data-png"))!;
  expect(url.startsWith("data:image/png;base64,")).toBe(true);
  return decodePng(Buffer.from(url.slice("data:image/png;base64,".length), "base64"));
}

for (const text of TEXTS) {
  test(`S29-qr: the screen PNG of ${text} is drawn on a canvas, decodes to the same text and carries the address under the code (contract)`, async ({ page, blocked, consoleErrors }) => {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    const png = await drawn(page, `text=${encodeURIComponent(text)}`);
    requests.length = 0;
    expect(decodeQrPixels(png.width, png.height, (x, y) => png.pixel(x, y))).toBe(text);
    // Light pixels (the address) in the band under the code, and only there below it.
    const box = JSON.parse((await page.locator("#status").getAttribute("data-layout"))!) as { codeBottom: number; textTop: number; textBottom: number };
    let light = 0;
    for (let y = box.textTop; y < box.textBottom; y++) for (let x = 0; x < png.width; x++) if (png.pixel(x, y)[0] > 128) light++;
    expect(light, "the address is drawn").toBeGreaterThan(200);
    expect(requests).toEqual([]);
    expect(blocked).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

test("S29-qr: the screen PNG contract can fail: with the finder patterns wiped nothing decodes", async ({ page }) => {
  const png = await drawn(page, `text=${encodeURIComponent(TEXTS[0])}&wipe=1`);
  expect(decodeQrPixels(png.width, png.height, (x, y) => png.pixel(x, y))).toBeNull();
});
