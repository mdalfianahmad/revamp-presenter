/**
 * Session 16, in Chromium and WebKit on the production bundle. No PRD criterion: Alfian's request
 * of 4 December 2026 ("Mouse/trackpad wheel scrolling on the audience screen while presenting a
 * text-only page, in addition to the arrow keys. Smooth, no jumps.").
 *
 * Input surface (S16 decision, NOTES.md): the wheel over the host's live preview (the panel, or
 * the top-bar preview when collapsed) drives the live text through the presenting reducer, like
 * the keys (US-030-AC1). The published presenting state is what the audience page is given, so
 * its scroll fraction is read from the in-memory bridge, frame by frame.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import { WHEEL } from "../../src/presenting/limits";

const N = "No PRD criterion: Alfian's request, 4 December 2026 — wheel scroll";
const LONG_TEXT = Array.from({ length: 80 }, (_, i) => `<p>Line ${i + 1} of the fixture text, long enough to wrap and scroll.</p>`).join("");
const TEXT = { kind: "text", title: "Fixture text", payload: { html: LONG_TEXT, zoom: 160, scroll: 0 } };
const SLIDES = { kind: "slides", title: "Fixture slides", payload: { images: ["data:image/png;base64,AA==", "data:image/png;base64,AB=="], index: 0 } };

async function open(page: Page, live: unknown, audience = "live") {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript((v) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = v;
  }, { audience, live, keyboard: "on", idleScreen: "revamp" });
  await page.goto("/");
  if (audience !== "idle") await page.locator("[data-control-bar]").waitFor();
  await page.locator("[data-preview]").waitFor();
  await page.evaluate(() => document.fonts.ready);
}

type Snap = { audience: string; live: { kind: string; payload: { scroll?: number; index?: number } } | null } | null;
const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot() as Snap);
const scroll = async (page: Page) => (await snapshot(page))?.live?.payload.scroll;

/** Start recording the published scroll fraction on every frame. */
const record = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __REVAMP_MEMORY__: { snapshot(): Snap }; __samples: number[]; __recording: boolean };
    w.__samples = [];
    w.__recording = true;
    const tick = () => {
      const s = w.__REVAMP_MEMORY__.snapshot();
      if (s?.live) w.__samples.push(s.live.payload.scroll as number);
      if (w.__recording) requestAnimationFrame(tick);
    };
    tick();
  });
const stopRecording = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __samples: number[]; __recording: boolean };
    w.__recording = false;
    return w.__samples;
  });

/** The live text's scroll range in audience viewports, measured in the preview (same layout as the audience). */
const rangeViewports = (page: Page) =>
  page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>("[data-preview] [data-audience-text-scroller]")!;
    const column = scroller.querySelector<HTMLElement>("[data-audience-text-column]")!;
    return (column.offsetHeight - scroller.clientHeight) / scroller.clientHeight;
  });

async function overPreview(page: Page) {
  const box = (await page.locator("[data-preview]").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * Wait until the wheel driver holds no input (`data-wheel-busy` on the preview is not "true") and
 * the published scroll has stopped changing.
 */
async function settled(page: Page) {
  let last = -1;
  await expect
    .poll(async () => {
      const busy = await page.locator('[data-preview][data-wheel-busy="true"]').count();
      const now = (await scroll(page)) ?? -1;
      const same = busy === 0 && now === last;
      last = now;
      return same;
    }, { intervals: [100] })
    .toBe(true);
}

function monotonic(samples: number[], sign: 1 | -1) {
  for (let i = 1; i < samples.length; i++) expect(sign * (samples[i] - samples[i - 1])).toBeGreaterThanOrEqual(0);
}

test(`${N}: trackpad-sized wheel deltas over the live preview scroll the audience text smoothly, monotonic, never past the end`, async ({ page, consoleErrors }) => {
  await open(page, TEXT);
  const range = await rangeViewports(page);
  expect(range).toBeGreaterThan(2);
  // Largest move of the fraction in one frame: the per-frame step over the scroll range.
  const maxFrameStep = WHEEL.maxStepViewports / range;
  await overPreview(page);
  await record(page);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 6);
  await settled(page);
  const down = await stopRecording(page);
  const after = (await scroll(page))!;
  expect(after).toBeGreaterThan(0);
  // Proportional: 40 x 6 px is 240 px of wheel, 240 / pxPerViewport viewports.
  expect(after).toBeCloseTo((240 / WHEEL.pxPerViewport) / range, 6);
  monotonic(down, 1);
  for (let i = 1; i < down.length; i++) expect(down[i] - down[i - 1]).toBeLessThanOrEqual(maxFrameStep + 1e-9);
  expect(Math.max(...down)).toBeLessThanOrEqual(1);

  // Mouse notches far past the end: the fraction rises frame by frame and stops at exactly 1.
  await record(page);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 400);
  await settled(page);
  const toEnd = await stopRecording(page);
  expect(await scroll(page)).toBe(1);
  monotonic(toEnd, 1);
  expect(Math.max(...toEnd)).toBe(1);
  for (let i = 1; i < toEnd.length; i++) expect(toEnd[i] - toEnd[i - 1]).toBeLessThanOrEqual(maxFrameStep + 1e-9);

  // The preview (the audience renderer) shows the text at its end.
  const moved = await page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>("[data-preview] [data-audience-text-scroller]")!;
    const column = scroller.querySelector<HTMLElement>("[data-audience-text-column]")!;
    return (scroller.getBoundingClientRect().top - column.getBoundingClientRect().top) / scroller.getBoundingClientRect().height;
  });
  expect(moved).toBeCloseTo(range, 2);

  // And back up to exactly 0.
  await record(page);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, -400);
  await settled(page);
  const up = await stopRecording(page);
  expect(await scroll(page)).toBe(0);
  monotonic(up, -1);
  expect(Math.min(...up)).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test(`${N}: still scrolls while black, and black stays`, async ({ page }) => {
  await open(page, TEXT, "black");
  await overPreview(page);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => scroll(page)).toBeGreaterThan(0);
  expect((await snapshot(page))!.audience).toBe("black");
});

test(`${N}: with the presenting keyboard off the wheel leaves the live text alone`, async ({ page }) => {
  await open(page, TEXT);
  await page.locator("[data-control-bar]").getByRole("button", { name: "Keyboard: on" }).click();
  await expect(page.locator("[data-control-bar]").getByRole("button", { name: "Keyboard: off" })).toBeVisible();
  await overPreview(page);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 200);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await scroll(page)).toBe(0);
});

test(`${N}: no effect on live slides and nothing while idle`, async ({ page }) => {
  await open(page, SLIDES);
  await overPreview(page);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 200);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect((await snapshot(page))!.live!.payload.index).toBe(0);

  await page.locator("[data-control-bar]").getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-control-bar]")).toHaveCount(0);
  const before = await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { mutationCount(): number } }).__REVAMP_MEMORY__.mutationCount());
  await overPreview(page);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 200);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { mutationCount(): number } }).__REVAMP_MEMORY__.mutationCount())).toBe(before);
  expect((await snapshot(page))!.audience).toBe("idle");
});

// Review of PR #17 (BLOCKING 1): input past the end was kept, so reverse input was swallowed.
const TEXT_FOUR = { kind: "text", title: "Fixture text", payload: { html: LONG_TEXT.split("</p>").slice(0, 40).join("</p>") + "</p>", zoom: 160, scroll: 0 } };

test(`${N}: 20 notches down past the end, then 1 notch up as soon as the end is reached, moves the text up one notch`, async ({ page }) => {
  await open(page, TEXT_FOUR);
  const range = await rangeViewports(page);
  expect(range).toBeGreaterThan(1);
  expect(range).toBeLessThan(20 * 0.25 - 0.5);
  await overPreview(page);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 100);
  await expect.poll(() => scroll(page), { intervals: [5] }).toBe(1);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => scroll(page)).toBeLessThan(1);
  await settled(page);
  expect(await scroll(page)).toBeCloseTo(1 - 100 / WHEEL.pxPerViewport / range, 6);
});

test(`${N}: a fling past the end, then reverse input, moves the text up within the next frames`, async ({ page }) => {
  await open(page, TEXT_FOUR);
  const frames = await page.evaluate(async () => {
    const w = window as unknown as { __REVAMP_MEMORY__: { snapshot(): Snap } };
    const at = () => w.__REVAMP_MEMORY__.snapshot()!.live!.payload.scroll as number;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const preview = document.querySelector("[data-preview]")!;
    const fire = (deltaY: number) => preview.dispatchEvent(new WheelEvent("wheel", { deltaY, deltaMode: 0, bubbles: true, cancelable: true }));
    // A momentum fling: many large deltas at once, far more than the text is long.
    for (let i = 0; i < 40; i++) fire(400);
    for (let i = 0; i < 600 && at() < 1; i++) await frame();
    if (at() !== 1) return -1;
    fire(-40);
    for (let n = 1; n <= 30; n++) {
      await frame();
      if (at() < 1) return n;
    }
    return Infinity;
  });
  expect(frames).toBeGreaterThan(0);
  expect(frames).toBeLessThanOrEqual(3);
});

