/**
 * Session 16 (review of PR #17), Chromium and WebKit on the production bundle: US-030-AC7 for live
 * text. While black the room sees nothing, but Down and Page Down still scroll the live text (the
 * host preview lays the text out hidden to measure the steps). Earlier tests covered black with
 * paged kinds only.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";

const LONG_TEXT = Array.from({ length: 80 }, (_, i) => `<p>Line ${i + 1} of the fixture text, long enough to wrap and scroll.</p>`).join("");
const TEXT = { kind: "text", title: "Fixture text", payload: { html: LONG_TEXT, zoom: 160, scroll: 0 } };

type Snap = { audience: string; live: { payload: { scroll: number } } };
const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot() as Snap);

test("US-030-AC7: while black, Down and Page Down still scroll live text, and the audience stays black", async ({ page, consoleErrors }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript((v) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = v;
  }, { audience: "black", live: TEXT, keyboard: "on", idleScreen: "revamp" });
  await page.goto("/");
  await page.locator("[data-control-bar]").waitFor();
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
  });
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await snapshot(page)).live.payload.scroll).toBeGreaterThan(0);
  const down = (await snapshot(page)).live.payload.scroll;
  await page.keyboard.press("PageDown");
  await expect.poll(async () => (await snapshot(page)).live.payload.scroll).toBeGreaterThan(down);
  // A Page Down step is 0.9 / 0.25 = 3.6 times a Down step (neither reaches the end here).
  const pageDown = (await snapshot(page)).live.payload.scroll;
  expect((pageDown - down) / down).toBeCloseTo(3.6, 2);
  expect((await snapshot(page)).audience).toBe("black");
  await expect(page.locator('[data-preview] [data-audience-screen="black"]')).toHaveCount(1);
  expect(consoleErrors).toEqual([]);
});
