/**
 * The Mawlid and PDFs rail entries (US-058, US-059) in Chromium and WebKit on the production bundle:
 * the real file chooser and real pdf.js, whose bookmarks become the section buttons.
 * `bookmarks.pdf` has 6 pages and the sections Tahlil (1), Yā Laṭīfan Lam Yazal (3) and Doa (5).
 */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { PACKAGED_PDFS } from "../../src/pdf/packaged";
import { test, expect } from "../harness/fixtures";

const PDF = "tests/fixtures/pdf/bookmarks.pdf";
const SECTIONS = ["Tahlil", "Yā Laṭīfan Lam Yazal", "Doa"];

async function open(page: Page) {
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto("/");
}

async function choose(page: Page, button: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator(button).click();
  await (await chooser).setFiles(PDF);
}

const live = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): { live?: { kind: string } } | null } }).__REVAMP_MEMORY__.snapshot()?.live);

test("US-058-AC4: at 1024x600 the Hadrah PDF's own bookmarks are its section buttons, and each goes to its page", async ({ page, consoleErrors }) => {
  await open(page);
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="pdfs"]').click();
  await choose(page, '[data-pdf-slot="hadrah-basaudan"] button');
  await expect(page.locator('[data-pdf-slot="hadrah-basaudan"] [data-pdf-slot-file]')).toContainText("bookmarks.pdf", { timeout: 20_000 });
  await page.locator('[data-rail-entry="mawlid"]').click();
  await page.getByRole("button", { name: "Hadrah Basaudan", exact: true }).click();
  await expect(page.locator('[data-pdf-state="ready"]')).toBeVisible({ timeout: 20_000 });
  const chips = page.locator("[data-slide-section]");
  await expect(chips).toHaveText(SECTIONS);
  await chips.nth(1).click();
  await expect(page.locator("[data-slide-counter]")).toHaveText("3 / 6");
  await expect(page.locator('[data-slide-section][aria-current="true"]')).toHaveText([SECTIONS[1]]);
  const send = page.locator("[data-send-to-screen] button");
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await send.click();
  await expect.poll(async () => (await live(page))?.kind).toBe("pdf");
  expect(consoleErrors).toEqual([]);
});

test("US-059-AC1: a PDF chosen on the PDFs page opens at once, is sent, and is listed for next time", async ({ page, consoleErrors }) => {
  await open(page);
  await page.locator('[data-rail-entry="pdfs"]').click();
  await choose(page, "[data-pdfs-choose]");
  await expect(page.locator('[data-pdf-state="ready"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".pdf-view__title")).toHaveText("bookmarks");
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 6");
  const send = page.locator("[data-send-to-screen] button");
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await send.click();
  await expect.poll(async () => (await live(page))?.kind).toBe("pdf");
  await page.locator('[data-rail-entry="pdfs"]').click();
  await expect(page.locator("[data-pdfs-open]")).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});

test("US-058-AC3: with nothing chosen, the real packed Hadrah PDF opens with its 16 sections, each at its page", async ({ page, consoleErrors }) => {
  const path = PACKAGED_PDFS["hadrah-basaudan"];
  await page.route(`**/${path}`, (route) => route.fulfill({ status: 200, contentType: "application/pdf", body: readFileSync(path) }));
  await open(page);
  await page.locator('[data-rail-entry="mawlid"]').click();
  await page.getByRole("button", { name: "Hadrah Basaudan", exact: true }).click();
  await expect(page.locator('[data-pdf-state="ready"]')).toBeVisible({ timeout: 20_000 });
  const chips = page.locator("[data-slide-section]");
  await expect(chips).toHaveCount(16);
  const starts = [1, 3, 13, 79, 147, 179, 213, 233, 244, 261, 282, 302, 319, 345, 376, 413];
  for (const [i, start] of starts.entries()) {
    await chips.nth(i).click();
    await expect(page.locator("[data-slide-counter]")).toHaveText(`${start} / 437`);
  }
  expect(consoleErrors).toEqual([]);
});
