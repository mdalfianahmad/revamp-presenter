/**
 * US-004-AC5: the contract checks can fail. Each one is run with the thing it depends on
 * removed (the font files, the pdf.js worker) and must report failure. The recorded red
 * output of the real removal (files deleted from the build) is in NOTES.md, session 1.
 */
import { test, expect } from "../harness/fixtures";
import { setTextAndReportFonts } from "./fonts";
import { inkedPixels } from "./pdf-probe";
import { CONTRACT_ORIGIN } from "./origins";

test("US-004-AC5: the font check goes red when the bundled font files are missing", async ({ page }) => {
  await page.route(/\.woff2?(\?.*)?$/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  const report = await setTextAndReportFonts(page);
  expect(report.every((r) => r.faces > 0)).toBe(true);
  expect(report.map((r) => r.loaded)).toEqual([false, false, false]);
});

test("US-004-AC5: the pdf.js check goes red when the pdf.js worker is missing", async ({ page }) => {
  await page.route(/pdf\.worker[^/]*\.m?js(\?.*)?$/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto(`${CONTRACT_ORIGIN}/pdf.html`);
  await expect(page.locator("#status")).toHaveAttribute("data-status", "error", { timeout: 20_000 });
  expect((await inkedPixels(page)).inked).toBe(0);
});
