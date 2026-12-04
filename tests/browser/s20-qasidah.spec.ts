/**
 * Session 20, Alfian's requests of 5 December 2026, in Chromium and WebKit on the production bundle:
 * the Qasidah search field filters the grid live, and a qasidah added from a PDF (through the in-memory
 * bridge, the seam every browser test uses: the real form, the real file chooser, real pdf.js) opens
 * at its page 1 and its Send is drawn by the audience page.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import index from "../../src/qasidah/qasidah-index.json" with { type: "json" };

const SEARCH = "No PRD criterion: Alfian's request, 5 December 2026: qasidah search";
const ADD = "No PRD criterion: Alfian's request, 5 December 2026: add a qasidah from a PDF";

async function openGrid(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail-entry="qasidah"]').click();
  await expect(page.locator("[data-qasidah-grid]")).toBeVisible();
}

const ids = (page: Page) => page.locator("[data-qasidah-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-qasidah-id")));
const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());

test(`${SEARCH}: typing in the search field filters the grid live (Latin in any case, Arabic with or without tashkeel); no match says so; clearing restores all`, async ({ page, consoleErrors }) => {
  await openGrid(page);
  const field = page.locator("[data-qasidah-search]");
  await expect(field).toBeVisible();
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(index.entries.length);
  await field.fill("TAQWALLAH");
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(1);
  expect(await ids(page)).toEqual(["alayka-bi-taqwallah"]);
  await field.fill("ابكي");
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(1);
  expect(await ids(page)).toEqual(["abki-ala-al-quds"]);
  // Shown exactly as stored.
  const q = index.entries.find((e) => e.id === "abki-ala-al-quds")!;
  expect(await page.locator('[data-qasidah-id="abki-ala-al-quds"] [data-qasidah-arabic]').textContent()).toBe(q.arabic);
  await field.fill("zzzz");
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(0);
  await expect(page.locator("[data-qasidah-no-match]")).toBeVisible();
  await field.fill("");
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(index.entries.length);
  expect(consoleErrors).toEqual([]);
});

test(`${ADD}: a PDF added through the form is listed after the bundled qasidahs, opens at its page 1 through pdf.js, and its Send is drawn on the audience page`, async ({ page, context, consoleErrors }) => {
  test.setTimeout(90_000);
  await openGrid(page);
  await page.locator("[data-qasidah-add-open]").click();
  await page.locator("[data-qasidah-add-file]").setInputFiles("tests/fixtures/pdf/four-three.pdf");
  await page.locator("[data-qasidah-add-name]").fill("Fixture Qasidah");
  await page.locator("[data-qasidah-add-arabic]").fill("قَصِيدَة");
  await page.locator("[data-qasidah-add-submit]").click();
  const tile = page.locator('[data-qasidah-id="added:qasidah-1"]');
  await expect(tile).toBeVisible({ timeout: 20_000 });
  expect((await ids(page)).slice(-1)).toEqual(["added:qasidah-1"]);
  expect(await ids(page)).toHaveLength(index.entries.length + 1);
  await expect(tile.locator("[data-qasidah-tag]")).toBeVisible();
  expect(await tile.locator("[data-qasidah-arabic]").textContent()).toBe("قَصِيدَة");

  // The added qasidah is searched too: a query only a bundled qasidah matches hides it, and so does
  // a query that matches nothing (the no-match message shows); a query it matches keeps it.
  const field = page.locator("[data-qasidah-search]");
  await field.fill("taqwallah");
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(1);
  await expect(tile).toHaveCount(0);
  await field.fill("zzzz");
  await expect(tile).toHaveCount(0);
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(0);
  await expect(page.locator("[data-qasidah-no-match]")).toBeVisible();
  await field.fill("fixture");
  expect(await ids(page)).toEqual(["added:qasidah-1"]);
  await field.fill("");
  await expect(page.locator("[data-qasidah-id]")).toHaveCount(index.entries.length + 1);

  await tile.click();
  await expect(page.locator('[data-pdf-state="ready"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 1");
  const send = page.getByRole("button", { name: "Send to screen" });
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await send.click();
  const snap = (await snapshot(page)) as { live: { kind: string; title: string; payload: { added: string; page: number; pageCount: number; pages: string[] } } };
  expect(snap.live.kind).toBe("pdf");
  expect(snap.live.title).toBe("Fixture Qasidah");
  expect(snap.live.payload).toMatchObject({ added: "added:qasidah-1", page: 1, pageCount: 1 });
  expect(snap.live.payload.pages[0]).toMatch(/^data:image\/jpeg;base64,/);

  const audience = await context.newPage();
  await audience.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = { ...(s as object), idleScreen: "revamp" };
  }, snap);
  await audience.goto("/audience.html");
  const img = audience.locator('[data-audience-screen="live"] img');
  await expect(img).toHaveCount(1);
  expect(await img.getAttribute("src")).toBe(snap.live.payload.pages[0]);
  // four-three.pdf is filled blue: the centre of the drawn image is blue. JPEG is opaque, so a read
  // with alpha 0 means WebKit had not drawn it yet (S18, ruling E2): read again until opaque.
  let px: number[] = [];
  await expect
    .poll(async () => {
      px = await img.evaluate(async (i: HTMLImageElement) => {
        if (!i.complete) await new Promise((r) => i.addEventListener("load", r, { once: true }));
        await i.decode();
        const c = document.createElement("canvas");
        c.width = i.naturalWidth;
        c.height = i.naturalHeight;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(i, 0, 0);
        return Array.from(ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data);
      });
      return px[3];
    })
    .toBe(255);
  expect(px[2]).toBeGreaterThan(150);
  expect(px[0]).toBeLessThan(80);
  expect(consoleErrors).toEqual([]);
});
