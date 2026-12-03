/**
 * Contract: pdf.js (`pdfjs-dist`, legacy build) renders the first page of a fixture PDF to a
 * non-blank canvas in both engines, from a production build (tests/contract/dist/, built with the
 * app's Vite config) with network blocked.
 */
import { test, expect } from "../harness/fixtures";
import { CONTRACT_ORIGIN } from "./origins";
import { inkedPixels } from "./pdf-probe";

test("US-004-AC4: a fixture PDF's first page renders to a non-blank canvas through pdf.js", async ({ page, consoleErrors, blocked }) => {
  await page.goto(`${CONTRACT_ORIGIN}/pdf.html`);
  await expect(page.locator("#status")).toHaveAttribute("data-status", "rendered", { timeout: 20_000 });
  const px = await inkedPixels(page);
  expect(px.width).toBeGreaterThan(100);
  expect(px.height).toBeGreaterThan(100);
  expect(px.inked).toBeGreaterThan(px.width * px.height * 0.05);
  expect(consoleErrors).toEqual([]);
  expect(blocked).toEqual([]);
});
