/**
 * US-052-AC12, the "pinch does not zoom" half, driven as a real gesture: the real tablet page,
 * served by session 26's real tablet server (tests/harness/tablet.ts), in a mobile Chromium
 * context with a touch screen, pinched with two fingers through the DevTools protocol
 * (`Input.dispatchTouchEvent`, the path a real touch screen takes through the browser's gesture
 * recognizer). The page must not zoom: `visualViewport.scale` stays 1 and the stage's box on the
 * screen does not move or grow.
 *
 * The control: the same page from the same server, with its zoom blocking taken out by a route
 * that only this test uses (the viewport meta made zoomable, `touch-action: none` made `auto` in
 * the page's own stylesheet). The same gesture must zoom it, so the test can tell pass from fail.
 *
 * Chromium only: the tablets run Android Chrome. Playwright has no two-finger touch in WebKit
 * (`page.touchscreen` taps with one finger, there is no DevTools protocol), so WebKit cannot
 * perform a pinch even on the control page (NOTES.md, Decisions for Alfian, S27 fix).
 * Double tap: neither engine zooms even the control page on a double tap (Linux Chromium's gesture
 * recognizer has double tap support switched off; WebKit has none), so that half stays covered by
 * the structural checks in us-052-live.spec.ts and is reported as a proxy, not a pass.
 */
import { test, expect } from "../harness/tablet";
import { settled, STAGE_HD, textView } from "../harness/tablet-views";
import type { Page } from "@playwright/test";
import type { Tablet } from "../harness/tablet";

const SCREEN = { width: 1280, height: 800 };

/** The test-only route that takes the page's zoom blocking out (the control). */
async function allowZoom(page: Page, tablet: Tablet) {
  await page.route(tablet.origin + "/", async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1.0" />');
    await route.fulfill({ response, body: html });
  });
  await page.route(tablet.origin + "/assets/remote-*.css", async (route) => {
    const response = await route.fetch();
    const css = (await response.text()).replaceAll("touch-action:none", "touch-action:auto");
    await route.fulfill({ response, body: css });
  });
}

async function open(page: Page, tablet: Tablet) {
  const view = textView();
  // Full screen refused, as a browser may: Chromium pins the zoom to 1 while in full screen, so
  // the first touch's full screen (US-052-AC13) would hide whether the page itself blocks zoom.
  // Both the control and the tablet page get exactly this, so only the zoom blocking differs.
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error("full screen refused"));
  });
  await tablet.publish(view, STAGE_HD);
  await page.goto(tablet.origin + "/");
  await settled(page, view);
}

/** The zoom of the page and where the stage is drawn on the screen, in screen pixels. */
function onScreen(page: Page) {
  return page.evaluate(() => {
    const vv = window.visualViewport!;
    const r = document.querySelector("[data-remote-stage]")!.getBoundingClientRect();
    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      scale: round(vv.scale),
      stage: [round((r.left - vv.offsetLeft) * vv.scale), round((r.top - vv.offsetTop) * vv.scale), round(r.width * vv.scale), round(r.height * vv.scale)],
    };
  });
}

/** Two fingers put down near the centre and spread apart, as on a touch screen. */
async function pinchOut(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const cx = SCREEN.width / 2;
  const cy = SCREEN.height / 2;
  const fingers = (d: number) => [
    { x: cx - d, y: cy, id: 0 },
    { x: cx + d, y: cy, id: 1 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(20) });
  for (let d = 30; d <= 300; d += 10) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(d) });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
  await cdp.detach();
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
}

test.describe("pinch on a touch screen", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: SCREEN });

  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "Playwright has no two-finger touch in WebKit; the tablets run Android Chrome (NOTES.md, S27 fix)");
  });

  test("US-052-AC12 control: the same pinch zooms the tablet page once its zoom blocking is taken out, so the gesture is real", async ({ page, tablet }) => {
    await allowZoom(page, tablet);
    await open(page, tablet);
    const before = await onScreen(page);
    expect(before.scale).toBe(1);
    await pinchOut(page);
    const after = await onScreen(page);
    expect(after.scale).toBeGreaterThan(1.5);
    expect(after.stage[2]).toBeGreaterThan(before.stage[2] * 1.5);
  });

  test("US-052-AC12: a two-finger pinch on the tablet page does not zoom it; scale stays 1 and the stage's box on the screen is unchanged", async ({ page, tablet }) => {
    await open(page, tablet);
    const before = await onScreen(page);
    expect(before.scale).toBe(1);
    await pinchOut(page);
    expect(await onScreen(page)).toEqual(before);
    expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
  });
});
