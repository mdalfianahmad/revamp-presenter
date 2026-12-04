/**
 * Session 12, in Chromium and WebKit on the production bundle: a real revamp.sg page without slide
 * images (READ/NOR item 9, captured from the live site on 4 December 2026 as
 * tests/fixtures/revamp/sayyidul-istighfar.format-json.json) presents end to end as text: the
 * host text view, the itinerary tag, Send as kind `text`, the audience screen and its scrolling
 * (US-030-AC1), and offline from a prepared cache (US-043).
 */
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import { openReadItem, readItems } from "../harness/pages";
import type { PageNode } from "../../src/config/schema";
import { jsonUrl } from "../../src/pages/url";

const SAYYIDUL_JSON = readFileSync("tests/fixtures/revamp/sayyidul-istighfar.format-json.json", "utf8");
const item = (n: number) => readItems()[n - 1] as PageNode;

type Snapshot = { audience: string; live: { kind: string; title: string; payload: { html: string; zoom: number; scroll: number } } };

async function serve(page: Page, url: string) {
  const table = { [jsonUrl(url)]: { status: 200, contentType: "application/json;charset=utf-8", body: SAYYIDUL_JSON } };
  await page.addInitScript((t) => {
    (window as unknown as { __REVAMP_MEMORY_PAGES__?: unknown }).__REVAMP_MEMORY_PAGES__ = t;
  }, table);
}

/** The page's Arabic heading (the doa itself) exactly as stored in the fixture (PRD "Text rule"). */
const storedArabic = (page: Page) =>
  page.evaluate((json) => {
    const doc = new DOMParser().parseFromString((JSON.parse(json) as { mainContent: string }).mainContent, "text/html");
    return doc.querySelector("h2")!.textContent!;
  }, SAYYIDUL_JSON);

const snapshot = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot() as Snapshot);

async function openItemNine(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await openReadItem(page, item(9).label);
  await expect(page.locator('[data-page-state="text"]')).toBeVisible();
}

/** A separate audience page holding only `state` (the audience renders the state it is given). */
async function audienceWith(context: BrowserContext, state: Snapshot) {
  const audience = await context.newPage();
  await audience.setViewportSize({ width: 1280, height: 720 });
  await audience.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = { ...(s as object), idleScreen: "revamp" };
  }, state);
  await audience.goto("/audience.html");
  await expect(audience.locator('[data-audience-kind="text"]')).toBeVisible();
  return audience;
}

/** How far the live text column has moved up inside its viewport, in viewport heights. */
const movedViewports = (audience: Page) =>
  audience.evaluate(async () => {
    await document.fonts.ready;
    const scroller = document.querySelector<HTMLElement>("[data-audience-text-scroller]")!;
    const column = scroller.querySelector<HTMLElement>("[data-audience-text-column]")!;
    const moved = scroller.getBoundingClientRect().top - column.getBoundingClientRect().top;
    return { moved: moved / scroller.clientHeight, range: (column.offsetHeight - scroller.clientHeight) / scroller.clientHeight };
  });

test("US-013-AC4: READ item 9 on the real page without slide images shows its text in the host view, and Send puts kind text on the audience screen", async ({ page, context, consoleErrors }) => {
  await serve(page, item(9).url);
  await openItemNine(page);
  const line = await storedArabic(page);
  expect(await page.locator("[data-text-body] h2").evaluate((el) => el.textContent)).toBe(line);
  expect(await page.locator('[data-text-body] h2 span[lang="ar"]').first().evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
  await expect(page.locator("[data-text-zoom]")).toHaveText("160%");

  await page.getByRole("button", { name: "Send to screen" }).click();
  const sent = await snapshot(page);
  expect(sent.audience).toBe("live");
  expect(sent.live.kind).toBe("text");
  expect(sent.live.title).toBe(item(9).label);
  expect(sent.live.payload).toMatchObject({ zoom: 160, scroll: 0 });

  const audience = await audienceWith(context, sent);
  expect(await audience.locator("[data-audience-text-column] h2").evaluate((el) => el.textContent)).toBe(line);
  expect(await audience.locator('[data-audience-text-column] h2 span[lang="ar"]').first().evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
  await expect(audience.locator("[data-audience-text-column]")).toContainText("Sayyidul Istighfar");
  expect(consoleErrors).toEqual([]);
});

test("US-030-AC1: the real text page live on the audience scrolls: Down by 25 percent of the viewport, then Page Down by 90 percent", async ({ page, context }) => {
  await serve(page, item(9).url);
  await openItemNine(page);
  // At the largest text size the page is longer than two screens (at 160% it is not).
  for (let z = 160; z < 260; z += 20) await page.getByRole("button", { name: "Larger text" }).click();
  await expect(page.locator("[data-text-zoom]")).toHaveText("260%");
  await page.getByRole("button", { name: "Send to screen" }).click();
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
  });
  const start = await snapshot(page);
  expect(start.live.payload).toMatchObject({ zoom: 260, scroll: 0 });

  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await snapshot(page)).live.payload.scroll).toBeGreaterThan(0);
  const down = await snapshot(page);
  await page.keyboard.press("PageDown");
  await expect.poll(async () => (await snapshot(page)).live.payload.scroll).toBeGreaterThan(down.live.payload.scroll);
  const pageDown = await snapshot(page);

  const at0 = await movedViewports(await audienceWith(context, start));
  expect(at0.moved).toBeCloseTo(0, 2);
  // Neither step is cut short by the end of the text.
  expect(at0.range).toBeGreaterThan(1.15);
  const atDown = await movedViewports(await audienceWith(context, down));
  expect(atDown.moved).toBeCloseTo(0.25, 1);
  const atPageDown = await movedViewports(await audienceWith(context, pageDown));
  expect(atPageDown.moved - atDown.moved).toBeCloseTo(0.9, 1);
});

test("US-009-AC5: an auto item serving the real text page reads \"Page\" before and after its first fetch", async ({ page }) => {
  const auto = item(1);
  expect(auto.render).toBe("auto");
  await serve(page, auto.url);
  await page.goto("/");
  await page.getByRole("button", { name: "REVAMP" }).click();
  await page.getByRole("button", { name: "READ" }).click();
  const tag = page.locator(`[data-view="list"] [data-label="${auto.label}"] [data-row-tag]`);
  await expect(tag).toHaveText("Page");
  await page.locator(`[data-view="list"] [data-label="${auto.label}"]`).click();
  await expect(page.locator('[data-page-state="text"]')).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(tag).toHaveText("Page");
});

test("US-043-AC3: with a prepared cache and the network gone, READ item 9 still shows its text with the saved date and sends kind text", async ({ page, context }) => {
  await serve(page, item(9).url);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail="settings"]').click();
  await page.locator("[data-offline-prepare]").click();
  await expect(page.locator("[data-offline-summary]")).toBeVisible();
  await expect(page.locator('[data-offline-summary] [data-item-status="saved"]')).not.toHaveCount(0);

  // The network is gone: the website answers nothing from now on.
  await page.evaluate(() => {
    (window as unknown as Record<string, unknown>).__REVAMP_MEMORY_PAGES__ = {};
  });
  await page.locator('[data-rail="home"]').click();
  await openReadItem(page, item(9).label);
  await expect(page.locator('[data-page-state="text"]')).toBeVisible();
  await expect(page.locator("[data-saved-copy]")).toContainText("Saved copy from");
  const line = await storedArabic(page);
  expect(await page.locator("[data-text-body] h2").evaluate((el) => el.textContent)).toBe(line);

  await page.getByRole("button", { name: "Send to screen" }).click();
  const sent = await snapshot(page);
  expect(sent.live.kind).toBe("text");
  const audience = await audienceWith(context, sent);
  expect(await audience.locator("[data-audience-text-column] h2").evaluate((el) => el.textContent)).toBe(line);
});
