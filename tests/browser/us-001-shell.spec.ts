import { test, expect, HOST_UI_SELECTOR, openAudience } from "../harness/fixtures";
import type { Page } from "@playwright/test";

const SEEDED_LIVE = {
  audience: "live",
  live: { kind: "image", payload: { png: "fixture" }, title: "Fixture" },
  keyboard: "on",
};

async function memorySnapshot(page: Page) {
  return page.evaluate(() => {
    const probe = (window as unknown as { __REVAMP_MEMORY__?: { snapshot(): unknown; mutationCount(): number } })
      .__REVAMP_MEMORY__;
    if (!probe) throw new Error("in-memory bridge probe missing");
    return { state: probe.snapshot(), mutations: probe.mutationCount() };
  });
}

async function hammer(page: Page) {
  const box = page.viewportSize()!;
  for (const [fx, fy] of [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95], [0.5, 0.1]]) {
    await page.mouse.click(box.width * fx, box.height * fy);
    await page.mouse.dblclick(box.width * fx, box.height * fy);
    await page.mouse.click(box.width * fx, box.height * fy, { button: "right" });
  }
  const all = page.locator("[data-audience-root] *");
  const n = await all.count();
  for (let i = 0; i < n; i++) await all.nth(i).click({ force: true, trial: false }).catch(() => undefined);
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "PageDown", "PageUp", "Space", "Enter",
    "Escape", "b", "B", ".", "Home", "End", "Tab", "+", "-", "Control+r", "F5", "Delete", "Backspace"]) {
    await page.keyboard.press(key);
  }
  await page.mouse.wheel(0, 600);
}

test("US-001-AC1: host page is titled Revamp Presenter and shows Home", async ({ page, consoleErrors }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Revamp Presenter");
  await expect(page.locator('[data-route="home"]')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("US-001-AC2: audience page with no presenting state renders the idle screen and no host UI", async ({ page, consoleErrors }) => {
  await openAudience(page);
  const idle = page.locator('[data-audience-screen="idle"]');
  await expect(idle).toBeVisible();
  const logoLoaded = await idle.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
  expect(logoLoaded).toBe(true);
  await expect(page.locator(HOST_UI_SELECTOR)).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test("US-001-AC3: clicks and key presses at the audience page leave presenting state unchanged (no state)", async ({ page }) => {
  await openAudience(page);
  const before = await memorySnapshot(page);
  await hammer(page);
  const after = await memorySnapshot(page);
  expect(after).toEqual(before);
  expect(after.mutations).toBe(0);
});

test("US-001-AC3: clicks and key presses at the audience page leave presenting state unchanged (live state)", async ({ page }) => {
  await page.addInitScript((seed) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = seed;
  }, SEEDED_LIVE);
  await openAudience(page);
  const before = await memorySnapshot(page);
  expect(before.state).toEqual(SEEDED_LIVE);
  await hammer(page);
  const after = await memorySnapshot(page);
  expect(after.state).toEqual(SEEDED_LIVE);
  expect(after.mutations).toBe(0);
});
