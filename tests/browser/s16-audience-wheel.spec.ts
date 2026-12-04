/**
 * Session 16, Chromium and WebKit on the production bundle. No PRD criterion: Alfian's request,
 * 4 December 2026 — wheel on audience window (US-001-AC3 amended with his approval). A real wheel
 * over the audience page is forwarded to the host as a wheel intent (read here through the
 * in-memory bridge's read-only probe); the audience page changes no state and shows no control.
 * The host side (intent into the wheel driver and reducer) is in tests/unit/s16-audience-wheel.test.tsx
 * and the native channel in src-tauri/tests/us_001_audience_wheel.rs.
 */
import type { Page } from "@playwright/test";
import { test, expect, HOST_UI_SELECTOR } from "../harness/fixtures";

const N = "No PRD criterion: Alfian's request, 4 December 2026 — wheel on audience window";
const TEXT = { kind: "text", title: "T", payload: { html: "<p>Line</p>".repeat(60), zoom: 160, scroll: 0 } };
const SLIDES = { kind: "slides", title: "S", payload: { images: ["data:image/png;base64,AA=="], index: 0 } };

type Probe = { snapshot(): unknown; mutationCount(): number; audienceWheels(): { deltaY: number; deltaMode: number }[] };
const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: Probe }).__REVAMP_MEMORY__.snapshot());
const mutations = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: Probe }).__REVAMP_MEMORY__.mutationCount());
const wheels = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: Probe }).__REVAMP_MEMORY__.audienceWheels());

async function openAudience(page: Page, seed: unknown) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, seed);
  await page.goto("/audience.html");
  await page.locator("[data-audience-screen]").waitFor();
}

test(`${N}: a real wheel over the live text is forwarded as wheel intents; no state changes and no control appears`, async ({ page, consoleErrors }) => {
  await openAudience(page, { audience: "live", live: TEXT, keyboard: "on", idleScreen: "revamp" });
  await expect(page.locator('[data-audience-kind="text"]')).toBeVisible();
  const before = await snapshot(page);
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, -40);
  await expect.poll(() => wheels(page).then((w) => w.length)).toBe(2);
  const got = await wheels(page);
  expect(got.map((w) => w.deltaMode)).toEqual([0, 0]);
  expect(got[0].deltaY).toBeGreaterThan(0);
  expect(got[1].deltaY).toBeLessThan(0);
  expect(await snapshot(page)).toEqual(before);
  expect(await mutations(page)).toBe(0);
  expect(await page.locator(HOST_UI_SELECTOR).count()).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test(`${N}: nothing is forwarded while idle or with live slides`, async ({ page }) => {
  await openAudience(page, { audience: "live", live: SLIDES, keyboard: "on", idleScreen: "revamp" });
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, 100);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect((await wheels(page)).length).toBe(0);
  await page.goto("about:blank");

  const idle = await page.context().newPage();
  await openAudience(idle, null);
  await idle.mouse.move(640, 360);
  await idle.mouse.wheel(0, 100);
  await idle.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect((await wheels(idle)).length).toBe(0);
});
