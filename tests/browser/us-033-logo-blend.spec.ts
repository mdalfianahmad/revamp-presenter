// Logo white boxes (session 13, Alfian's request of 4 December 2026: "I don't like the cream
// behind the white of the logo"). `btb.png` and `revamp.png` are RGB with a solid white
// background; on a cream plate the white must disappear into the plate (CSS multiply blend,
// one shared class), while the artwork keeps its colours. Production bundle, Chromium and WebKit,
// real screenshot pixels. The logo files themselves are never changed.
import { test, expect } from "../harness/fixtures";
import type { Locator, Page } from "@playwright/test";
import { decodePng } from "../harness/png";

type RGB = [number, number, number];
const idle = (idleScreen: string) => ({ audience: "idle", live: null, keyboard: "on", idleScreen });

/** Largest per-channel difference. */
const diff = (a: RGB, b: RGB) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

async function seedAndOpen(page: Page, path: string, width: number, height: number, seed: unknown) {
  await page.setViewportSize({ width, height });
  if (seed) {
    await page.addInitScript((s) => {
      (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
    }, seed);
  }
  await page.goto(path);
}

/**
 * Where the logo picture is drawn: the image content rectangle inside the <img> box
 * (object-fit: contain), and a point of the plate behind it, outside the picture.
 */
async function geometry(plate: Locator) {
  await plate.locator("img").evaluate((img: HTMLImageElement) => img.decode());
  // Two frames, so the decoded picture is painted before the screenshot.
  await plate.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return plate.evaluate((el) => {
    const img = el.querySelector("img") as HTMLImageElement;
    const b = img.getBoundingClientRect();
    const s = Math.min(b.width / img.naturalWidth, b.height / img.naturalHeight);
    const w = img.naturalWidth * s;
    const h = img.naturalHeight * s;
    const p = el.getBoundingClientRect();
    const padTop = b.top - p.top;
    return {
      content: { x: b.left + (b.width - w) / 2, y: b.top + (b.height - h) / 2, w, h },
      // The plate's own colour: top middle of the plate, inside its padding above the image box.
      plate: { x: p.left + p.width / 2, y: p.top + padTop / 2 },
    };
  });
}

async function shot(page: Page) {
  const png = decodePng(await page.screenshot());
  const k = png.width / page.viewportSize()!.width;
  return (x: number, y: number): RGB => png.pixel(Math.floor(x * k), Math.floor(y * k));
}

/**
 * The four corners of the former white box (4 % in from each corner of the picture, outside the
 * artwork, which starts at 5 % or more) equal the plate colour, not white.
 */
async function expectNoWhiteBox(page: Page, plate: Locator, what: string) {
  const g = await geometry(plate);
  const px = await shot(page);
  const bg = px(g.plate.x, g.plate.y);
  expect(diff(bg, [255, 255, 255]), `${what}: the plate is cream, not white`).toBeGreaterThan(5);
  const { x, y, w, h } = g.content;
  const dx = Math.max(1, w * 0.04);
  const dy = Math.max(1, h * 0.04);
  for (const [cx, cy] of [[x + dx, y + dy], [x + w - dx, y + dy], [x + dx, y + h - dy], [x + w - dx, y + h - dy]]) {
    const p = px(cx, cy);
    expect(diff(p, bg), `${what}: corner (${cx.toFixed(1)}, ${cy.toFixed(1)}) is ${p}, plate ${bg}`).toBeLessThanOrEqual(3);
  }
  return { g, px };
}

/** btb: a known interior pixel (the dark bamboo segment, source rgb 89,87,84) keeps its colour. */
async function expectBtbArtwork(page: Page, plate: Locator, what: string) {
  const { g, px } = await expectNoWhiteBox(page, plate, what);
  const p = px(g.content.x + g.content.w * 0.49, g.content.y + g.content.h * 0.4);
  expect(diff(p, [89, 87, 84]), `${what}: bamboo pixel ${p}`).toBeLessThanOrEqual(16);
}

/** revamp: the red V and the green Λ are still strongly red and green (sketched strokes, so the strongest pixel of each region). */
async function expectRevampArtwork(page: Page, plate: Locator, what: string) {
  const { g, px } = await expectNoWhiteBox(page, plate, what);
  const { x, y, w, h } = g.content;
  const best = (x0: number, x1: number, y0: number, y1: number, score: (p: RGB) => number) => {
    let top: RGB = [0, 0, 0];
    const step = Math.max(0.5, w / 400);
    for (let yy = y + h * y0; yy < y + h * y1; yy += step)
      for (let xx = x + w * x0; xx < x + w * x1; xx += step) {
        const p = px(xx, yy);
        if (score(p) > score(top)) top = p;
      }
    return top;
  };
  const red = best(0.28, 0.46, 0.1, 0.5, (p) => p[0] - Math.max(p[1], p[2]));
  const green = best(0.5, 0.72, 0.35, 0.85, (p) => p[1] - Math.max(p[0], p[2]));
  // The strokes are thin: drawn under 100 px wide (the 48 px rail circle) they are averaged with
  // the background, so the margin is lower there.
  const small = w < 100;
  expect(red[0] - Math.max(red[1], red[2]), `${what}: red V ${red}`).toBeGreaterThanOrEqual(small ? 40 : 90);
  expect(green[1] - Math.max(green[0], green[2]), `${what}: green ${green}`).toBeGreaterThanOrEqual(small ? 20 : 40);
}

// No PRD criterion names the white box: Alfian's request, 4 December 2026. Tagged with the
// criteria whose logo surfaces it changes.

test("US-033-AC4: audience idle btb logo: no white box on the cream plate, artwork colours kept", async ({ page, consoleErrors }) => {
  await seedAndOpen(page, "/audience.html", 1280, 720, idle("btb"));
  await expectBtbArtwork(page, page.locator("[data-audience-plate]"), "audience btb");
  expect(consoleErrors).toEqual([]);
});

test("US-033-AC4: audience idle revamp logo: no white box on the cream plate, artwork colours kept", async ({ page }) => {
  await seedAndOpen(page, "/audience.html", 1280, 720, idle("revamp"));
  await expectRevampArtwork(page, page.locator("[data-audience-plate]"), "audience revamp");
});

test("US-007-AC1: Home btb and revamp logo buttons: no white box on the cream tile, artwork colours kept", async ({ page, consoleErrors }) => {
  await seedAndOpen(page, "/", 1280, 800, null);
  await page.locator(".logo-tile").first().waitFor();
  await expectBtbArtwork(page, page.locator('.logo-tile[data-programme="btb"] .logo-tile__plate'), "home btb");
  await expectRevampArtwork(page, page.locator('.logo-tile[data-programme="revamp"] .logo-tile__plate'), "home revamp");
  expect(consoleErrors).toEqual([]);
});

test("US-007-AC3: Home logo button while hovered: the white box takes the hover colour of the tile", async ({ page }) => {
  await seedAndOpen(page, "/", 1280, 800, null);
  const tile = page.locator('.logo-tile[data-programme="revamp"]');
  await tile.hover();
  const plate = tile.locator(".logo-tile__plate");
  // Wait for the hover transition to settle.
  await expect.poll(() => plate.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(246, 240, 213)");
  await page.waitForTimeout(250);
  await expectNoWhiteBox(page, plate, "home revamp hovered");
});

test("US-010-AC3: rail logo (revamp): no white box on the cream circle", async ({ page }) => {
  await seedAndOpen(page, "/", 1280, 800, null);
  await expectRevampArtwork(page, page.locator('[data-rail="logo"]'), "rail");
});

test("US-032-AC3: host preview of the idle screen: no white box on the cream plate", async ({ page }) => {
  await seedAndOpen(page, "/", 1280, 800, null);
  await expectNoWhiteBox(page, page.locator("[data-preview] [data-audience-plate]"), "preview revamp");
});
