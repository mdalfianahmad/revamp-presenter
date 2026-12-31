/**
 * Session 19, Alfian's request of 5 December 2026, in Chromium and WebKit on the production bundle:
 * the Resources rail entry shows the native list (section headings, nine subgroup headings, the
 * items; session 22: three sections, 32 items), and its items open like the itinerary pages: a page with slide images in the slides
 * viewer, the text-only sayyidul-istighfar page (captured from the live site) as text. Pages are
 * served by the bundle's in-memory bridge (`__REVAMP_MEMORY_PAGES__`).
 */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import { serveContentImages } from "../harness/pages";
import { isMenu, type MenuNode, type PageNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode } from "../../src/nav/model";
import { jsonUrl } from "../../src/pages/url";

const SAYYIDUL_JSON = readFileSync("tests/fixtures/revamp/sayyidul-istighfar.format-json.json", "utf8");
const DOA_JSON = readFileSync("tests/fixtures/revamp/doa-before-studying.format-json.json", "utf8");
const TITLE = "No PRD criterion: Alfian's request, 5 December 2026";

const list = () => findNode(seedConfig().resources, RESOURCES_LIST_ID) as MenuNode;
const sections = () => list().children as MenuNode[];
// Session 22 (ruling F): a section may hold its own items (Mawlid) before its subgroups.
const groups = () => sections().flatMap((s) => s.children.filter(isMenu));
const items = () => sections().flatMap((s) => [...s.children.filter((n) => !isMenu(n)), ...s.children.filter(isMenu).flatMap((g) => g.children)]) as PageNode[];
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

test(`${TITLE}: the Resources rail entry shows the list with its three section headings (session 22), its subgroup headings (ten since US-062) and 40 items, and no embedded page`, async ({ page }) => {
  await openResources(page);
  await expect(view(page).locator('[data-group-depth="1"] > h2[data-group-title]')).toHaveText(sections().map((s) => s.label));
  await expect(view(page).locator('[data-group-depth="2"] > h3[data-group-title]')).toHaveText(groups().map((g) => g.label));
  await expect(view(page).locator(".list-row")).toHaveCount(40);
  expect(await view(page).locator(".list-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-label")))).toEqual(items().map((n) => n.label));
  // Headings and the first and last rows are on screen or reachable by scrolling the list.
  await expect(view(page).locator("h2[data-group-title]").first()).toBeVisible();
  await view(page).locator(".list-row").last().scrollIntoViewIfNeeded();
  await expect(view(page).locator(".list-row").last()).toBeVisible();
  await expect(page.locator("[data-resources-area], [data-resources-state]")).toHaveCount(0);
});

test("US-011-AC4: a Resources item with slide images opens in the slides viewer", async ({ page }) => {
  await serveContentImages(page);
  await openResources(page);
  const item = bySlug("doa-before-studying");
  await view(page).locator(`.list-row[data-node-id="${item.id}"]`).click();
  await expect(page.locator('[data-page-state="slides"]')).toBeVisible();
  await expect(page.locator("[data-crumb]")).toHaveText(["Home", "Resources", item.label]);
});

test("US-011-AC4: the text-only Resources item sayyidul-istighfar opens as text, its Arabic exactly as stored", async ({ page }) => {
  await openResources(page);
  const item = bySlug("sayyidul-istighfar");
  await view(page).locator(`.list-row[data-node-id="${item.id}"]`).click();
  await expect(page.locator('[data-page-state="text"]')).toBeVisible();
  const stored = await page.evaluate((json) => new DOMParser().parseFromString((JSON.parse(json) as { mainContent: string }).mainContent, "text/html").querySelector("h2")!.textContent!, SAYYIDUL_JSON);
  expect(await page.locator("[data-text-body] h2").first().textContent()).toBe(stored);
});
