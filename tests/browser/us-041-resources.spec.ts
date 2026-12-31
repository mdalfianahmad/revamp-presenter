import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";

async function openSettings(page: Page) {
  await page.goto("/");
  await page.locator('[data-view="home"]').waitFor();
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="links"]').click();
  await expect(page.locator('[data-view="settings"]')).toBeVisible();
  await expect(page.locator("[data-resource-list]")).toBeVisible();
}

test("US-041-AC1: in the built app the resource list is one scrollable list showing every node, the last one reachable", async ({ page, consoleErrors }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSettings(page);
  const list = page.locator("[data-resource-list]");
  const metrics = await list.evaluate((el) => ({
    overflowY: getComputedStyle(el).overflowY,
    scrollable: el.scrollHeight > el.clientHeight,
    rows: el.querySelectorAll("[data-node-id]").length,
  }));
  expect(["auto", "scroll"]).toContain(metrics.overflowY);
  expect(metrics.scrollable).toBe(true);
  expect(metrics.rows).toBeGreaterThan(30);
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const lastRow = list.locator("[data-node-id]").last();
  const box = await lastRow.boundingBox();
  const listBox = await list.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(listBox!.y + listBox!.height + 1);
  expect(box!.y).toBeGreaterThanOrEqual(listBox!.y - 1);
  expect(consoleErrors).toEqual([]);
});

test("US-041-AC2: in the built app a label edited in Settings shows on the hub without a restart", async ({ page }) => {
  await openSettings(page);
  const input = page.locator('[data-resource-list] [data-node-id="recharge"] input[data-field="label"]');
  await input.fill("RECHARGE EDITED");
  await input.press("Enter");
  await page.locator('[data-rail="home"]').click();
  await page.locator('.logo-tile[data-programme="relite"]').click();
  await expect(page.locator('.hub-tile[data-node-id="recharge"]')).toHaveAttribute("data-label", "RECHARGE EDITED");
});

test("US-041-AC3: in the built app a bad link shows the message and keeps the old link", async ({ page }) => {
  await openSettings(page);
  const row = page.locator('[data-resource-list] [data-node-id="recharge"]');
  const url = row.locator('input[data-field="url"]');
  const before = await url.inputValue();
  await url.fill("not a link");
  await url.press("Enter");
  await expect(row).toContainText("Enter a full link starting with https://");
  await page.locator('[data-rail="home"]').click();
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="links"]').click();
  await expect(page.locator('[data-resource-list] [data-node-id="recharge"] input[data-field="url"]')).toHaveValue(before);
});
