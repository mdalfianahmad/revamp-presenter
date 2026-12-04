/**
 * Session 17, Alfian's request of 4 December 2026: the Qasidah grid and the bundled Qasidah PDF in
 * Chromium and WebKit on the production bundle, through real pdf.js (the app's bundled worker).
 * The PDF ships in the installer's resources, not in the web bundle; the in-memory bridge fetches
 * it at its resource path, which this test answers with the real file (read only).
 */
import type { Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { test, expect } from "../harness/fixtures";
import index from "../../src/qasidah/qasidah-index.json" with { type: "json" };
import { QASIDAH_PDF } from "../../src/qasidah/source";

const NAME = "No PRD criterion: Alfian's request, 4 December 2026 — Qasidah";
const PDF = readFileSync(QASIDAH_PDF.path);

async function servePdf(page: Page) {
  await page.route(`**/${QASIDAH_PDF.path}`, (route) => route.fulfill({ status: 200, contentType: "application/pdf", body: PDF }));
}

async function openGrid(page: Page, viewport = { width: 1280, height: 800 }) {
  await page.setViewportSize(viewport);
  await servePdf(page);
  await page.goto("/");
  await page.locator('[data-rail-entry="qasidah"]').click();
  await expect(page.locator("[data-qasidah-grid]")).toBeVisible();
}

const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());

/**
 * An image's natural size and the share of its sampled pixels that are not near-black. The page
 * images are JPEG (always opaque), so a fully transparent read (alpha 0) means WebKit had not drawn
 * the image into the canvas yet: the read is repeated until opaque, as in us-017-pdf.spec.ts
 * (S18, ruling E2: synchronisation only; the checks on the opaque read are unchanged).
 */
const drawn = async (page: Page, selector: string) => {
  let last: Awaited<ReturnType<typeof readDrawn>> | undefined;
  await expect.poll(async () => (last = await readDrawn(page, selector)).alpha).toBe(255);
  return last!;
};
const readDrawn = (page: Page, selector: string) =>
  page.locator(selector).evaluate(async (i: HTMLImageElement) => {
    if (!i.complete) await new Promise((r) => i.addEventListener("load", r, { once: true }));
    // WebKit can report a large data-URL image complete before it is decoded (S18, ruling E2).
    await i.decode();
    const c = document.createElement("canvas");
    c.width = i.naturalWidth;
    c.height = i.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(i, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    let n = 0;
    for (let k = 0; k < d.length; k += 4 * 997) {
      n++;
      if (d[k] + d[k + 1] + d[k + 2] > 60) lit++;
    }
    return { w: i.naturalWidth, h: i.naturalHeight, lit: lit / n, alpha: d[3] };
  });

test(`${NAME}: the grid lists every qasidah in index order with its Arabic name exactly as stored`, async ({ page, consoleErrors }) => {
  await openGrid(page);
  const tiles = page.locator("[data-qasidah-id]");
  await expect(tiles).toHaveCount(index.entries.length);
  expect(await tiles.evaluateAll((els) => els.map((e) => e.getAttribute("data-qasidah-id")))).toEqual(index.entries.map((e) => e.id));
  const shown = await page.locator("[data-qasidah-id]").evaluateAll((els) =>
    els.map((e) => ({ ar: e.querySelector("[data-qasidah-arabic]")?.textContent ?? null, tr: e.querySelector("[data-qasidah-transliteration]")?.textContent })),
  );
  expect(shown).toEqual(index.entries.map((e) => ({ ar: e.arabic, tr: e.transliteration })));
  expect(consoleErrors).toEqual([]);
});

test(`${NAME}: a button opens the real PDF at its start page through pdf.js; thumbnails stay lazy; Send puts that page on the audience screen`, async ({ page, context, consoleErrors }) => {
  test.setTimeout(120_000);
  const q = index.entries.find((e) => e.id === "ahmad-ya-habibi")!;
  await openGrid(page);
  await page.locator(`[data-qasidah-id="${q.id}"]`).click();
  await expect(page.locator('[data-pdf-state="ready"]')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-slide-counter]")).toHaveText(`${q.startPage} / ${index.pdf.pages}`);
  await expect(page.locator("[data-slide-stage] img")).toHaveCount(1, { timeout: 60_000 });
  const stage = await drawn(page, "[data-slide-stage] img");
  // A 959.76 x 540 pt page drawn to fit 1280 x 720, aspect ratio kept, with content on it.
  expect(stage.w).toBe(1280);
  expect(Math.abs(stage.h - 720)).toBeLessThanOrEqual(1);
  // The title page is white text on black: poppler's own render of page 169 at 1280x720 has 3.1 %
  // of these samples lit (checked 4 December 2026). A blank page gives 0.
  expect(stage.lit).toBeGreaterThan(0.015);
  expect(stage.lit).toBeLessThan(0.08);
  // 1206 thumbnails exist; only the few in view are drawn.
  await expect(page.locator("[data-thumb]")).toHaveCount(index.pdf.pages);
  expect(await page.locator('[data-thumb-loaded="true"]').count()).toBeLessThan(60);

  const send = page.getByRole("button", { name: "Send to screen" });
  await expect(send).toBeEnabled({ timeout: 60_000 });
  await send.click();
  const snap = (await snapshot(page)) as { live: { kind: string; title: string; payload: { source: string; firstPage: number; page: number; pageCount: number; pages: string[] } } };
  expect(snap.live.kind).toBe("pdf");
  expect(snap.live.title).toBe(q.transliteration);
  expect(snap.live.payload).toMatchObject({ source: "qasidah", firstPage: q.startPage, page: 1, pageCount: q.endPage - q.startPage + 1 });
  expect(snap.live.payload.pages[0]).toMatch(/^data:image\/jpeg;base64,/);

  const audience = await context.newPage();
  await audience.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = { ...(s as object), idleScreen: "revamp" };
  }, snap);
  await audience.goto("/audience.html");
  await expect(audience.locator('[data-audience-screen="live"]')).toBeVisible();
  const img = audience.locator('[data-audience-screen="live"] img');
  await expect(img).toHaveCount(1);
  expect(await img.getAttribute("src")).toBe(snap.live.payload.pages[0]);
  const shown = await drawn(audience, '[data-audience-screen="live"] img');
  expect(shown.w).toBe(1280);
  expect(shown.lit).toBeCloseTo(stage.lit, 2);
  expect(consoleErrors).toEqual([]);
});

test(`${NAME}: at 1024x600 the Resources and Qasidah rail entries are reachable and the grid scrolls in its own container`, async ({ page }) => {
  await openGrid(page, { width: 1024, height: 600 });
  for (const id of ["resources", "qasidah"]) {
    const el = page.locator(`[data-rail-entry="${id}"]`);
    await el.scrollIntoViewIfNeeded();
    await expect(el).toBeInViewport();
  }
  const last = page.locator("[data-qasidah-id]").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  const doc = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));
  expect(doc).toEqual({ x: 0, y: 0 });
});

test(`${NAME}: the PDF is packed once, as an installer resource byte for byte, and not in the web bundle`, () => {
  const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as { build: { frontendDist: string }; bundle: { resources: Record<string, string> } };
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  const entry = Object.entries(conf.bundle.resources).find(([, target]) => target === QASIDAH_PDF.path);
  expect(entry).toBeDefined();
  expect(sha(readFileSync(resolve("src-tauri", entry![0])))).toBe(index.pdf.sha256);
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  const dist = resolve("src-tauri", conf.build.frontendDist);
  expect(walk(dist).filter((f) => f.endsWith(".pdf"))).toEqual([]);
});
