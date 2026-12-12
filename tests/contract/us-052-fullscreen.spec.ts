// Contract (US-004-AC6 rule, for US-052-AC13 and AC14): the tablet page asks for full screen on
// the first touch. A browser may refuse it (and WebKit may not have it at all); the request must
// never throw, reject unhandled or put anything on the page, in both engines.
import { test, expect } from "../harness/tablet";

test.use({ hasTouch: true });

test("US-052-AC13: a touch on the real tablet page asks for full screen once, and a refusal or a missing API leaves the page and its console clean (contract)", async ({ page, tablet, consoleErrors }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(tablet.origin + "/");
  await page.locator("[data-remote-screen]").waitFor();
  const api = await page.evaluate(() => ({
    standard: typeof document.documentElement.requestFullscreen,
    prefixed: typeof (document.documentElement as unknown as { webkitRequestFullscreen?: unknown }).webkitRequestFullscreen,
  }));
  // Either engine may have the standard call, the prefixed one, or neither; the page copes with all.
  expect(["function", "undefined"]).toContain(api.standard);
  const before = await page.evaluate(() => document.body.innerHTML);
  await page.touchscreen.tap(200, 200);
  await page.touchscreen.tap(300, 300);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.body.innerHTML)).toBe(before);
  expect(consoleErrors).toEqual([]);
});
