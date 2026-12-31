/**
 * Slide PDFs in Chromium and WebKit on the production bundle, through real pdf.js (legacy build,
 * bundled worker): pick in Settings (US-016), view and Send (US-017), aspect ratio kept (AC2),
 * a 100-page PDF reaching page 100 with lazy thumbnails (AC4), rendering in both engines (AC5).
 */
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";

const FIXTURES = "tests/fixtures/pdf";

async function pickAndOpen(page: Page, file: string, viewport = { width: 1280, height: 800 }) {
  await page.setViewportSize(viewport);
  await page.goto("/");
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="pdfs"]').click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-pdf-slot="remind"] button').click();
  await (await chooser).setFiles(`${FIXTURES}/${file}`);
  await expect(page.locator('[data-pdf-slot="remind"] [data-pdf-slot-file]')).toContainText(file, { timeout: 20_000 });
  await page.locator('[data-rail="home"]').click();
  await page.getByRole("button", { name: "REVAMP" }).click();
  await page.getByRole("button", { name: "REMIND" }).click();
  await expect(page.locator('[data-pdf-state="ready"]')).toBeVisible({ timeout: 20_000 });
}

/**
 * Synchronisation only (orchestrator ruling E2), for both pixel reads in this file. In WebKit a
 * read sometimes comes back with every pixel transparent (alpha 0): in those runs a freshly decoded
 * copy of the same data URL, the live <img> and a software canvas all drew nothing in that same
 * call, while the data URL was the same 16143 characters as in passing runs and a later read had
 * the page's colour (10 in 300 runs of four-three.pdf with 4 workers). A JPEG has no transparent
 * pixel, so alpha 0 means "not drawn yet", never a black page: the read is repeated until it is
 * opaque, and the colour is then checked unchanged.
 */
async function opaque<T extends { alpha: number }>(read: () => Promise<T>): Promise<T> {
  let last: T | undefined;
  await expect.poll(async () => (last = await read()).alpha).toBe(255);
  return last!;
}

/** The stage image: its natural size, its box, the stage box and the colour at its centre. */
async function stageImage(page: Page) {
  const img = page.locator("[data-slide-stage] img");
  await expect(img).toHaveCount(1, { timeout: 20_000 });
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  return opaque(() => img.evaluate((i: HTMLImageElement) => {
    const c = document.createElement("canvas");
    c.width = i.naturalWidth;
    c.height = i.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(i, 0, 0);
    const px = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    const box = i.getBoundingClientRect();
    const stage = i.closest("[data-slide-stage]")!.getBoundingClientRect();
    return {
      natural: { w: i.naturalWidth, h: i.naturalHeight },
      box: { x: box.x, y: box.y, w: box.width, h: box.height },
      stage: { x: stage.x, y: stage.y, w: stage.width, h: stage.height },
      edge: px(Math.floor(i.naturalWidth / 40), Math.floor(i.naturalHeight / 2)),
      stageBg: getComputedStyle(i.closest("[data-slide-stage]")!).backgroundColor,
      alpha: ctx.getImageData(Math.floor(i.naturalWidth / 40), Math.floor(i.naturalHeight / 2), 1, 1).data[3],
    };
  }));
}

for (const [file, ratio, colour] of [
  ["portrait.pdf", 595 / 842, [204, 26, 26]],
  ["four-three.pdf", 800 / 600, [26, 51, 204]],
] as const) {
  test(`US-017-AC2: ${file} is fully visible with black bars, neither cropped nor stretched`, async ({ page, consoleErrors }) => {
    await pickAndOpen(page, file);
    const s = await stageImage(page);
    // Drawn at the page's own aspect ratio, and shown at that ratio.
    expect(s.natural.w / s.natural.h).toBeCloseTo(ratio, 2);
    expect(s.box.w / s.box.h).toBeCloseTo(ratio, 2);
    // Inside the stage, touching it on one axis only, with black bars on the other.
    expect(s.box.x).toBeGreaterThanOrEqual(s.stage.x - 0.5);
    expect(s.box.y).toBeGreaterThanOrEqual(s.stage.y - 0.5);
    expect(s.box.x + s.box.w).toBeLessThanOrEqual(s.stage.x + s.stage.w + 0.5);
    expect(s.box.y + s.box.h).toBeLessThanOrEqual(s.stage.y + s.stage.h + 0.5);
    const fillsWidth = Math.abs(s.box.w - s.stage.w) < 4;
    const fillsHeight = Math.abs(s.box.h - s.stage.h) < 4;
    expect(fillsWidth !== fillsHeight).toBe(true);
    expect(s.stageBg).toBe("rgb(0, 0, 0)");
    // US-017-AC5: real pdf.js output, the page's own colour near its edge.
    for (const [got, want] of s.edge.map((v, i) => [v, colour[i]])) expect(Math.abs(got - want)).toBeLessThan(24);
    expect(consoleErrors).toEqual([]);
  });
}

test("US-017-AC4: a 100-page PDF opens, reaches page 100, and thumbnails render lazily", async ({ page, consoleErrors, blocked }) => {
  await pickAndOpen(page, "hundred.pdf");
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 100");
  await expect(page.locator("[data-thumb]")).toHaveCount(100);
  await page.waitForTimeout(300);
  const loaded = () => page.locator('[data-thumb-loaded="true"]').count();
  expect(await loaded()).toBeGreaterThan(0);
  expect(await loaded()).toBeLessThan(30);
  await expect(page.locator('[data-thumb-index="99"] img')).toHaveCount(0);
  await page.locator("[data-thumb-strip]").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await page.locator('[data-thumb-index="98"]').click();
  await page.getByRole("button", { name: "Next slide" }).click();
  await expect(page.locator("[data-slide-counter]")).toHaveText("100 / 100");
  const s = await stageImage(page);
  expect(s.natural.w / s.natural.h).toBeCloseTo(16 / 9, 2);
  await expect(page.locator('[data-thumb-index="99"] img')).toHaveCount(1);
  expect(await loaded()).toBeLessThan(70);
  expect(consoleErrors).toEqual([]);
  expect(blocked).toEqual([]);
});

test("US-017-AC3: Send to screen sends kind pdf with the slot, the page shown and every page image", async ({ page }) => {
  await pickAndOpen(page, "four-three.pdf");
  const send = page.getByRole("button", { name: "Send to screen" });
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await send.click();
  const snap = await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());
  const live = (snap as { live: { kind: string; payload: { slot: string; page: number; pageCount: number; pages: string[] } } }).live;
  expect(live.kind).toBe("pdf");
  expect(live.payload).toMatchObject({ slot: "remind", page: 1, pageCount: 1 });
  expect(live.payload.pages[0]).toMatch(/^data:image\/jpeg;base64,/);
});

test("US-016-AC3: a file that is not a PDF is refused in the bundle and the slot keeps [choose .pdf]", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="pdfs"]').click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-pdf-slot="remind"] button').click();
  await (await chooser).setFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 this is not really a pdf") });
  await expect(page.locator('[data-card="pdf"] [role="alert"]')).toHaveText("This file is not a PDF the app can open. Code PDF-INVALID.", { timeout: 20_000 });
  await expect(page.locator('[data-pdf-slot="remind"] [data-pdf-slot-file]')).toHaveText("[choose .pdf]");
});

test("US-017-AC5: the fixture PDF renders through pdf.js in this engine from the production bundle", async ({ page, consoleErrors, blocked }) => {
  await pickAndOpen(page, "hundred.pdf");
  const s = await stageImage(page);
  // pdf.js drew the page: its cream background and the dark red bar of page 1 (1/100 of the width).
  expect(s.natural.w).toBeGreaterThan(1000);
  const sample = await opaque(() => page.locator("[data-slide-stage] img").evaluate((i: HTMLImageElement) => {
    const c = document.createElement("canvas");
    c.width = i.naturalWidth;
    c.height = i.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(i, 0, 0);
    const px = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    return { centre: px(c.width / 2, c.height / 2), bar: px(2, c.height - 4), barEnd: px(Math.floor(c.width / 50), c.height - 4), alpha: ctx.getImageData(c.width / 2, c.height / 2, 1, 1).data[3] };
  }));
  const near = (got: number[], want: number[]) => got.every((v, k) => Math.abs(v - want[k]) < 24);
  expect(near(sample.centre, [240, 232, 217])).toBe(true);
  expect(near(sample.bar, [153, 26, 31])).toBe(true);
  expect(near(sample.barEnd, [240, 232, 217])).toBe(true);
  // The bundled worker ran it: no request left the app.
  expect(blocked).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
