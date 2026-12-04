// A larger live preview panel (session 14, Alfian's request of 4 December 2026: "let's try giving
// live preview a larger panel"). While the audience is live or black the host shows the audience
// preview in its own panel docked on the right of the content area, below the top bar; while
// idle the design's small top-bar preview stays. Production bundle, Chromium and WebKit.
//
// Stated sizes (src/presenting/limits.ts, LIVE_PANEL_PREVIEW_STEPS): the panel's preview is
// 448x252 at 1280x800 (panel 479 px wide, content 709 px) and 256x144 at 1024x600, which is
// also the host window minimum (panel 287 px, content 645 px). Collapsed while live, the panel
// gives its width back and the design's 112x63 top-bar preview returns.
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { decodePng, solidPngDataUrl } from "../harness/png";
import { HOST_MIN_WINDOW } from "../../src/presenting/limits";

const SLIDE_RGB: [number, number, number] = [20, 90, 200];
const SLIDE2_RGB: [number, number, number] = [200, 60, 30];
const liveSeed = (audience: "live" | "black") => ({
  audience,
  live: { kind: "slides", title: "Fixture slides with a long title that the control bar shortens", payload: { images: [solidPngDataUrl(160, 90, SLIDE_RGB), solidPngDataUrl(160, 90, SLIDE2_RGB)], index: 0 } },
  keyboard: "on",
  idleScreen: "revamp",
});
const BAR = ["Previous", "Next", "Scroll up", "Scroll down", "Zoom out", "Zoom in", "Black", "Stop", "Keyboard: on"];
const LIVE_CONTROLS = [
  ...BAR.map((name) => `[data-control-bar] button[aria-label="${name}"], [data-control-bar] button:text-is("${name}")`),
  '[data-rail="present"]',
  '[data-rail="black"]',
  ".topbar__back",
  "[data-status]",
  "[data-live-panel-toggle]",
];
// The Quran view's primary controls (the content area while live).
const CONTENT_CONTROLS = [".quran-view__toggle", 'input[placeholder="number or name"]', "[data-send-to-screen] button", 'button:text-is("Set bookmark")'];

// The stated sizes: [window, expected panel preview width x height]. 1024x600 and the host minimum
// are the same size today; both are run so the minimum stays covered if either changes.
const SIZES: { name: string; w: number; h: number; preview: [number, number] }[] = [
  { name: "1280x800", w: 1280, h: 800, preview: [448, 252] },
  { name: "1024x600", w: 1024, h: 600, preview: [256, 144] },
  { name: `the host window minimum ${HOST_MIN_WINDOW.width}x${HOST_MIN_WINDOW.height}`, w: HOST_MIN_WINDOW.width, h: HOST_MIN_WINDOW.height, preview: [256, 144] },
];

async function open(page: Page, w: number, h: number, seed: unknown) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, seed);
  await page.goto("/");
  await page.locator(".topbar").waitFor();
  await page.locator('[data-rail="quran"]').click();
  await page.locator("[data-send-to-screen] button").waitFor();
}

const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());

/** The preview's rendered size, its drawn audience stage, and its box. */
function measure(page: Page, scope = "[data-live-panel]") {
  return page.locator(`${scope} [data-preview]`).evaluate((el) => {
    const stage = el.querySelector(".preview__stage")!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { width: el.clientWidth, height: el.clientHeight, stage: { width: stage.width, height: stage.height }, box: { x: r.x, y: r.y, right: r.right, bottom: r.bottom } };
  });
}

/** The colour at the centre of the preview, read from a real screenshot. */
async function centreColour(page: Page): Promise<[number, number, number]> {
  await page.locator("[data-preview] [data-audience-screen]").evaluate(async (el) => {
    for (const img of Array.from(el.querySelectorAll("img"))) await img.decode().catch(() => undefined);
  });
  const box = (await page.locator("[data-preview]").boundingBox())!;
  const shot = decodePng(await page.screenshot({ clip: { x: Math.round(box.x + box.width / 2) - 2, y: Math.round(box.y + box.height / 2) - 2, width: 4, height: 4 }, scale: "css" }));
  return shot.pixel(2, 2);
}
const near = (a: number[], b: number[], tol = 4) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

/** Visible inside the window and not covered: the centre and four inner points hit the element. */
function uncovered(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.right > window.innerWidth || r.bottom > window.innerHeight || r.left < 0 || r.top < 0) return `outside the window: ${JSON.stringify(r)}`;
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

for (const s of SIZES) {
  test(`US-032-AC2: at ${s.name} while live the preview panel is docked right of the content at ${s.preview[0]}x${s.preview[1]}, exactly 16:9, and shows the audience slide`, async ({ page, consoleErrors }) => {
    // Panel and size: no PRD criterion, Alfian's request, 4 December 2026. US-032-AC2: 16:9, renders the audience state.
    await open(page, s.w, s.h, liveSeed("live"));
    const panel = page.locator("[data-live-panel]");
    await expect(panel).toHaveCount(1);
    await expect(page.locator(".topbar [data-preview]")).toHaveCount(0);
    const m = await measure(page);
    expect([m.width, m.height]).toEqual(s.preview);
    expect(Math.abs((m.width * 9) / 16 - m.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.stage.width - m.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.stage.height - m.height)).toBeLessThanOrEqual(1);
    // Docked right, below the top bar, beside the content view (never over it), inside the window.
    const pb = (await panel.boundingBox())!;
    const top = (await page.locator(".topbar").boundingBox())!;
    const view = (await page.locator(".outlet__view").boundingBox())!;
    expect(pb.y).toBeGreaterThanOrEqual(top.y + top.height);
    expect(Math.round(pb.x + pb.width)).toBe(s.w);
    expect(pb.y + pb.height).toBeLessThanOrEqual(s.h);
    expect(view.x + view.width).toBeLessThanOrEqual(pb.x + 0.5);
    expect(m.box.bottom).toBeLessThanOrEqual(s.h);
    // The "Live" status sits with the panel.
    await expect(panel.locator("[data-status]")).toHaveText("Live");
    expect(near(await centreColour(page), SLIDE_RGB), "audience slide colour").toBe(true);
    // The page never scrolls sideways or down and the bar needs no scrollbar.
    const doc = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));
    expect(doc).toEqual({ x: 0, y: 0 });
    expect(await page.locator("[data-control-bar]").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test(`US-049-AC1: at ${s.name} while live every live control and the content view's primary controls are visible and not covered by the panel`, async ({ page }) => {
    await open(page, s.w, s.h, liveSeed("live"));
    await page.locator("[data-live-panel]").waitFor();
    for (const sel of [...LIVE_CONTROLS, ...CONTENT_CONTROLS]) expect(await uncovered(page, sel), sel).toBe("ok");
    // The content view stays usable: at least 640 px wide, and the verse list keeps room to read.
    expect((await page.locator(".outlet__view").boundingBox())!.width).toBeGreaterThanOrEqual(640);
    expect((await page.locator("[data-verse-list]").boundingBox())!.height).toBeGreaterThanOrEqual(120);
  });

  test(`US-032-AC3: at ${s.name} while black the panel keeps its size and shows solid black`, async ({ page }) => {
    await open(page, s.w, s.h, liveSeed("black"));
    await expect(page.locator("[data-live-panel] [data-audience-screen]")).toHaveAttribute("data-audience-screen", "black");
    const m = await measure(page);
    expect([m.width, m.height]).toEqual(s.preview);
    await expect(page.locator("[data-live-panel] [data-status]")).toHaveText("Audience: black");
    expect(near(await centreColour(page), [0, 0, 0])).toBe(true);
    for (const sel of [...LIVE_CONTROLS, ...CONTENT_CONTROLS]) expect(await uncovered(page, sel), sel).toBe("ok");
  });
}

test("live preview panel: collapse and expand while live never change audience state, keep the arrow keys live, and are remembered for the session", async ({ page }) => {
  // No PRD criterion: Alfian's request, 4 December 2026 (US-030-AC1 keys checked along the way).
  await open(page, 1280, 800, liveSeed("live"));
  const toggle = page.locator("[data-live-panel-toggle]");
  await expect(toggle).toHaveText("Hide preview");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const before = await snapshot(page);
  const viewWide = (await page.locator(".outlet__view").boundingBox())!.width;
  await toggle.click();
  await expect(page.locator("[data-live-panel]")).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);
  expect(JSON.stringify(before)).not.toMatch(/panel|collapse/i);
  // Collapsed: the width goes back to the content, the design's top-bar preview and status return.
  expect((await page.locator(".outlet__view").boundingBox())!.width).toBe(1280 - 92);
  const small = await measure(page, ".topbar");
  expect([small.width, small.height]).toEqual([112, 63]);
  await expect(page.locator(".topbar [data-status]")).toHaveText("Live");
  await expect(toggle).toHaveText("Show preview");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(await uncovered(page, "[data-live-panel-toggle]")).toBe("ok");
  // The toggle took no key handling: Right still pages the live content (US-030-AC1).
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => ((await snapshot(page)) as { live: { payload: { index: number } } }).live.payload.index).toBe(1);
  // Stop and Send again: the choice holds for the session.
  await page.locator("[data-control-bar]").getByRole("button", { name: "Stop", exact: true }).click();
  await page.locator("[data-send-to-screen] button").click();
  await page.locator("[data-control-bar]").waitFor();
  await expect(page.locator("[data-live-panel]")).toHaveCount(0);
  // Expand again.
  const sent = await snapshot(page);
  await toggle.click();
  await expect(page.locator("[data-live-panel]")).toHaveCount(1);
  expect(await snapshot(page)).toEqual(sent);
  expect([(await measure(page)).width, (await measure(page)).height]).toEqual([448, 252]);
  expect((await page.locator(".outlet__view").boundingBox())!.width).toBe(viewWide);
});

test("live preview panel: while idle there is no panel and the design's 112x63 top-bar preview stays", async ({ page }) => {
  // No PRD criterion: Alfian's request, 4 December 2026 (idle behaviour as decided in NOTES.md, S14).
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail="quran"]').click();
  await page.locator("[data-send-to-screen] button").waitFor();
  await expect(page.locator("[data-live-panel]")).toHaveCount(0);
  await expect(page.locator("[data-live-panel-toggle]")).toHaveCount(0);
  const m = await measure(page, ".topbar");
  expect([m.width, m.height]).toEqual([112, 63]);
  await expect(page.locator(".topbar [data-status]")).toHaveText("Display ready");
  expect((await page.locator(".outlet__view").boundingBox())!.width).toBe(1280 - 92);
  // Send opens the panel; Stop closes it again.
  await page.locator("[data-send-to-screen] button").click();
  await expect(page.locator("[data-live-panel]")).toHaveCount(1);
  await page.locator("[data-control-bar]").getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-live-panel]")).toHaveCount(0);
  expect([(await measure(page, ".topbar")).width, (await measure(page, ".topbar")).height]).toEqual([112, 63]);
});
