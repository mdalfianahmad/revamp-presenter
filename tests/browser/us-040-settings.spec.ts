// Settings on the production bundle (Chromium and WebKit): AC6 (never on the audience display) and
// AC7 (every control reachable by scrolling at a 1024x600 host window).
import { test, expect } from "../harness/fixtures";
import { SETTINGS_TABS } from "../../src/settings/screen/strings";
import { openTab } from "../harness/tabs";
import type { Page } from "@playwright/test";

async function openSettings(page: Page) {
  await page.goto("/");
  await page.locator('[data-view="home"]').waitFor();
  await page.locator('[data-rail="settings"]').click();
  await expect(page.locator('[data-view="settings"]')).toBeVisible();
  await expect(page.locator('[data-card="display"]')).toBeVisible();
}

test("US-040-AC7: at 1024x600 every Settings control can be scrolled into view and is not covered", async ({ page, consoleErrors }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await openSettings(page);
  const controls = page.locator('[data-view="settings"] :is(input, select, button, textarea, a[href])');
  // The Display card's four controls are on the first tab.
  for (const name of ["present-to", "fallback", "idle-screen", "text-size"]) {
    await expect(page.locator(`[data-card="display"] [data-field="${name}"]`)).toHaveCount(1);
  }
  const unreachable: string[] = [];
  let seen = 0;
  for (const tab of SETTINGS_TABS) {
    await openTab(page, tab.id);
    const count = await controls.count();
    seen += count;
    for (let i = 0; i < count; i++) {
      const el = controls.nth(i);
      await el.scrollIntoViewIfNeeded();
      const result = await el.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const inViewport = box.top >= 0 && box.left >= 0 && box.bottom <= window.innerHeight && box.right <= window.innerWidth && box.width > 0 && box.height > 0;
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        const label = node.getAttribute("data-field") ?? node.getAttribute("aria-label") ?? node.textContent?.slice(0, 30) ?? node.tagName;
        return { label, inViewport, reachable: hit !== null && (hit === node || node.contains(hit) || hit.contains(node)) };
      });
      if (!result.inViewport || !result.reachable) unreachable.push(`${tab.id} ${i}: ${result.label} ${JSON.stringify(result)}`);
    }
  }
  expect(seen).toBeGreaterThan(30); // display card, every resource row, About
  expect(unreachable).toEqual([]);
  // The page itself does not scroll sideways, and the Settings area is what scrolls.
  await openTab(page, "links");
  const overflow = await page.evaluate(() => ({
    pageScrollsSideways: document.documentElement.scrollWidth > window.innerWidth,
    settingsScrolls: (() => {
      const s = document.querySelector<HTMLElement>('[data-view="settings"]')!;
      return s.scrollHeight > s.clientHeight && ["auto", "scroll"].includes(getComputedStyle(s).overflowY);
    })(),
  }));
  expect(overflow).toEqual({ pageScrollsSideways: false, settingsScrolls: true });
  expect(consoleErrors).toEqual([]);
});

test("US-040-AC7: the last control of the Settings screen is reachable by scrolling the Settings area alone", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await openSettings(page);
  await openTab(page, "links");
  const last = page.locator('[data-view="settings"] :is(input, select, button)').last();
  const before = await last.boundingBox();
  expect(before!.y + before!.height).toBeGreaterThan(600); // not visible before scrolling
  await page.locator('[data-view="settings"]').evaluate((el) => (el.scrollTop = el.scrollHeight));
  const after = await last.boundingBox();
  expect(after!.y + after!.height).toBeLessThanOrEqual(600 + 1);
});

test("US-040-AC6: the host has no Send to screen on Settings, and the audience page carries no Settings code or control", async ({ page, browserName }) => {
  const loaded: string[] = [];
  page.on("response", async (r) => {
    const type = r.headers()["content-type"] ?? "";
    if (type.includes("javascript")) loaded.push(await r.text().catch(() => ""));
  });
  await page.goto("/audience.html");
  await page.locator("[data-audience-screen]").waitFor();
  await page.waitForLoadState("networkidle");
  expect(loaded.length, `${browserName}: the audience page loaded script`).toBeGreaterThan(0);
  const joined = loaded.join("\n");
  for (const marker of ["data-settings-card", "Default page text size", "Present to", "No second display"]) {
    expect(joined.includes(marker), `audience bundle contains "${marker}"`).toBe(false);
  }
  expect(await page.locator("input, select, button, textarea, [data-card]").count()).toBe(0);

  await openSettings(page);
  await expect(page.locator("[data-send-to-screen]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /send to screen/i })).toHaveCount(0);
});
