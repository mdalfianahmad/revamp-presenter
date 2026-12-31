/**
 * Session 19, Alfian's request of 5 December 2026, in Chromium and WebKit on the production bundle:
 * the Resources rail entry shows the native list (a tab per subgroup since US-064), and its items open like the itinerary pages: a page with slide images in the slides
 * viewer, the text-only sayyidul-istighfar page (captured from the live site) as text. Pages are
 * served by the bundle's in-memory bridge (`__REVAMP_MEMORY_PAGES__`).
 */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import { openTab, openTabOf, resourceTabs } from "../harness/tabs";
import { serveContentImages } from "../harness/pages";
import { isMenu, type MenuNode, type PageNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode } from "../../src/nav/model";
import { jsonUrl } from "../../src/pages/url";

const SAYYIDUL_JSON = readFileSync("tests/fixtures/revamp/sayyidul-istighfar.format-json.json", "utf8");
const DOA_JSON = readFileSync("tests/fixtures/revamp/doa-before-studying.format-json.json", "utf8");

const list = () => findNode(seedConfig().resources, RESOURCES_LIST_ID) as MenuNode;
const sections = () => list().children as MenuNode[];
const pagesIn = (g: MenuNode): PageNode[] => [...g.children.filter((n) => !isMenu(n)), ...g.children.filter(isMenu).flatMap(pagesIn)] as PageNode[];
const items = () => sections().flatMap(pagesIn);
const bySlug = (slug: string) => items().find((n) => n.url.endsWith(`/${slug}`))!;

async function openResources(page: Page) {
  const table = {
    [jsonUrl(bySlug("sayyidul-istighfar").url)]: { status: 200, contentType: "application/json;charset=utf-8", body: SAYYIDUL_JSON },
    [jsonUrl(bySlug("doa-before-studying").url)]: { status: 200, contentType: "application/json;charset=utf-8", body: DOA_JSON },
  };
  await page.addInitScript((t) => {
    (window as unknown as { __REVAMP_MEMORY_PAGES__?: unknown }).__REVAMP_MEMORY_PAGES__ = t;
  }, table);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail-entry="resources"]').click();
  await expect(page.locator('.outlet [data-view="resources"]')).toBeVisible();
}

const view = (page: Page) => page.locator('.outlet [data-view="resources"]');

for (const [width, height] of [[1280, 800], [1024, 600]] as const) {
  test(`US-064-AC1: at ${width}x${height} Resources shows its nine groups as tabs, all in sight, and every item on its tab, reachable by scrolling`, async ({ page }) => {
    await openResources(page);
    await page.setViewportSize({ width, height });
    const tabs = view(page).locator('[role="tab"]');
    await expect(tabs).toHaveText(resourceTabs().map((t) => t.label));
    await expect(tabs).toHaveCount(9);
    const labels: (string | null)[] = [];
    for (const tab of resourceTabs()) {
      await openTab(page, tab.id);
      for (const b of await tabs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect))) {
        expect(b.x + b.width).toBeLessThanOrEqual(width);
        expect(b.y + b.height).toBeLessThanOrEqual(height);
      }
      const rows = view(page).locator(".list-row");
      labels.push(...(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-label")))));
      await rows.last().scrollIntoViewIfNeeded();
      await expect(rows.last()).toBeInViewport();
      await view(page).evaluate((el) => (el.scrollTop = 0));
    }
    expect(labels).toEqual(items().map((n) => n.label));
    await expect(page.locator("[data-resources-area], [data-resources-state]")).toHaveCount(0);
  });
}

test("US-011-AC4: a Resources item with slide images opens in the slides viewer", async ({ page }) => {
  await serveContentImages(page);
  await openResources(page);
  const item = bySlug("doa-before-studying");
  await openTabOf(page, item.id);
  await view(page).locator(`.list-row[data-node-id="${item.id}"]`).click();
  await expect(page.locator('[data-page-state="slides"]')).toBeVisible();
  await expect(page.locator("[data-crumb]")).toHaveText(["Home", "Resources", item.label]);
});

test("US-011-AC4: the text-only Resources item sayyidul-istighfar opens as text, its Arabic exactly as stored", async ({ page }) => {
  await openResources(page);
  const item = bySlug("sayyidul-istighfar");
  await openTabOf(page, item.id);
  await view(page).locator(`.list-row[data-node-id="${item.id}"]`).click();
  await expect(page.locator('[data-page-state="text"]')).toBeVisible();
  const stored = await page.evaluate((json) => new DOMParser().parseFromString((JSON.parse(json) as { mainContent: string }).mainContent, "text/html").querySelector("h2")!.textContent!, SAYYIDUL_JSON);
  expect(await page.locator("[data-text-body] h2").first().textContent()).toBe(stored);
});
