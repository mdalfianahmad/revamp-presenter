// Presenting keyboard on the production host bundle: a real scrollable host view (the Settings
// resource list) must not move while live with the keyboard on, and must move once it is off.
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";

const LIVE = {
  audience: "live",
  live: { kind: "slides", title: "Fixture slides", payload: { images: ["data:image/png;base64,AA==", "data:image/png;base64,AB==", "data:image/png;base64,AC=="], index: 0 } },
  keyboard: "on",
  idleScreen: "revamp",
};

async function openSettingsLive(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, LIVE);
  await page.goto("/");
  await page.locator("[data-control-bar]").waitFor();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator('[data-tab="links"]').click();
  const list = page.locator(".res-list");
  await list.waitFor();
  // Give the list the scroll focus without focusing a field: click its scrollbar gutter area.
  const box = (await list.boundingBox())!;
  await page.mouse.click(box.x + box.width - 3, box.y + 40);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  return list;
}

const top = (list: ReturnType<Page["locator"]>) => list.evaluate((el) => el.scrollTop);
const liveIndex = (page: Page) =>
  page.evaluate(() => ((window as unknown as { __REVAMP_MEMORY__: { snapshot(): { live: { payload: { index: number } } } } }).__REVAMP_MEMORY__.snapshot()).live.payload.index);

test("US-030-AC2: while live with keyboard on, Page Down and Down do not scroll the host view; they move the live slide", async ({ page, consoleErrors }) => {
  const list = await openSettingsLive(page);
  await list.hover();
  for (const k of ["PageDown", "ArrowDown", "PageDown"]) await page.keyboard.press(k);
  await page.mouse.wheel(0, 0);
  expect(await top(list)).toBe(0);
  expect(await liveIndex(page)).toBe(2);
  expect(consoleErrors).toEqual([]);
});

test("US-030-AC4: with the keyboard toggled off, the same keys scroll the host view and leave the live slide", async ({ page }) => {
  const list = await openSettingsLive(page);
  await page.getByRole("button", { name: "Keyboard: on" }).click();
  await expect(page.getByRole("button", { name: "Keyboard: off" })).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await list.hover();
  const box = (await list.boundingBox())!;
  await page.mouse.click(box.x + box.width - 3, box.y + 40);
  for (const k of ["PageDown", "ArrowDown"]) await page.keyboard.press(k);
  await expect.poll(() => top(list)).toBeGreaterThan(0);
  expect(await liveIndex(page)).toBe(0);
});
