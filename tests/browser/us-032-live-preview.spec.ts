// A bigger live preview (session 13, Alfian's request of 4 December 2026: "The live preview can
// be bigger, so the user can see it without having to look at the audience's screen"). No PRD
// criterion sets its size; US-032-AC2 (16:9, in the top bar) still holds. Production bundle,
// Chromium and WebKit, at 1280x800 and at the host minimum 1024x600.
//
// Before (design/Main.dc.html, main at 255f3bf): 112x63 CSS px at every window size, live or not.
// After: while live or black, 208x117 (x1.86 in each direction, x3.45 in area), filling the band
// of the control bar and the top bar at the right; idle keeps the design's 112x63.
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { HOST_MIN_WINDOW, livePanelPreviewSize } from "../../src/presenting/limits";

const BEFORE = { width: 112, height: 63 };
const LIVE = {
  audience: "live",
  live: { kind: "slides", title: "Fixture slides with a long title that the control bar shortens", payload: { images: ["data:image/png;base64,AA=="], index: 0 } },
  keyboard: "on",
  idleScreen: "revamp",
};
const BAR = ["Previous", "Next", "Scroll up", "Scroll down", "Zoom out", "Zoom in", "Black", "Stop", "Keyboard: on"];

async function open(page: Page, width: number, height: number, audience = "live") {
  await page.setViewportSize({ width, height });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, { ...LIVE, audience });
  await page.goto("/");
  await page.locator("[data-control-bar]").waitFor();
  // A hub, so Back and the breadcrumb are on screen too.
  await page.getByRole("button", { name: "REVAMP", exact: true }).first().click();
  await page.locator(".topbar__back").waitFor();
}

/** The preview's inner (rendered) size and the drawn audience stage inside it. */
function measure(page: Page) {
  return page.locator("[data-preview]").evaluate((el) => {
    const stage = el.querySelector(".preview__stage")!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { width: el.clientWidth, height: el.clientHeight, stage: { width: stage.width, height: stage.height }, box: { x: r.x, y: r.y, right: r.right, bottom: r.bottom } };
  });
}

/** The control's centre and four inner points are the control itself: visible and not covered. */
function uncovered(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.right > window.innerWidth || r.bottom > window.innerHeight || r.left < 0 || r.top < 0) return `outside the window: ${JSON.stringify(r)}`;
    // 25 % in from each corner: inside round controls too (hit testing follows border-radius).
    const dx = r.width / 4;
    const dy = r.height / 4;
    const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + dx, r.top + dy], [r.right - dx, r.top + dy], [r.left + dx, r.bottom - dy], [r.right - dx, r.bottom - dy]];
    for (const [x, y] of pts) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(el === hit || el.contains(hit))) return `covered at ${x},${y} by ${hit ? hit.className || hit.tagName : "nothing"}`;
    }
    return "ok";
  });
}

const CONTROLS = [
  ...BAR.map((name) => `[data-control-bar] button[aria-label="${name}"], [data-control-bar] button:text-is("${name}")`),
  '[data-rail="present"]',
  '[data-rail="black"]',
  ".topbar__back",
  "[data-status]",
];

for (const [w, h] of [[1280, 800], [HOST_MIN_WINDOW.width, HOST_MIN_WINDOW.height]]) {
  test(`US-032-AC2: at ${w}x${h} the live preview is larger than before (112x63 to 208x117), exactly 16:9, and every live control stays visible and uncovered`, async ({ page, consoleErrors }) => {
    // No PRD criterion sets the size: Alfian's request, 4 December 2026.
    await open(page, w, h);
    const m = await measure(page);
    expect(m.width).toBeGreaterThanOrEqual(Math.round(BEFORE.width * 1.85));
    expect(m.height).toBeGreaterThanOrEqual(Math.round(BEFORE.height * 1.85));
    expect(m.width * m.height).toBeGreaterThanOrEqual(BEFORE.width * BEFORE.height * 3.4);
    // Audience aspect ratio (16:9) within 1 px, for the box and for the drawn audience inside it.
    expect(Math.abs((m.width * 9) / 16 - m.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.stage.width - m.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.stage.height - m.height)).toBeLessThanOrEqual(1);
    // Inside the window, and never over the content area below the top bar.
    expect(m.box.x).toBeGreaterThanOrEqual(0);
    expect(m.box.y).toBeGreaterThanOrEqual(0);
    expect(m.box.right).toBeLessThanOrEqual(w);
    // Narrowed under ruling F (session 14, Alfian's request of 4 December 2026: the live preview has its own panel beside the content view): was `m.box.bottom <= outlet.y`.
    const view = (await page.locator(".outlet__view").boundingBox())!;
    expect(m.box.x >= view.x + view.width || m.box.bottom <= view.y).toBe(true);
    for (const sel of CONTROLS) expect(await uncovered(page, sel), sel).toBe("ok");
    // The bar does not need its own scrollbar for that.
    const bar = await page.locator("[data-control-bar]").evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(bar).toBe(0);
    expect(consoleErrors).toEqual([]);
  });
}

test("US-032-AC3: the live preview keeps its size while black, and the idle preview keeps the design's 112x63", async ({ page }) => {
  // No PRD criterion sets the size: Alfian's request, 4 December 2026.
  await open(page, 1280, 800, "black");
  await expect(page.locator("[data-preview] [data-audience-screen]")).toHaveAttribute("data-audience-screen", "black");
  const black = await measure(page);
  // Narrowed under ruling F (session 14, Alfian's request of 4 December 2026: the live preview panel's size at 1280x800): was `[208, 117]`.
  expect([black.width, black.height]).toEqual([livePanelPreviewSize(1280).width, livePanelPreviewSize(1280).height]);
  for (const sel of CONTROLS) expect(await uncovered(page, sel), sel).toBe("ok");
  await page.locator("[data-control-bar]").getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-control-bar]")).toHaveCount(0);
  const idle = await measure(page);
  expect([idle.width, idle.height]).toEqual([BEFORE.width, BEFORE.height]);
});
