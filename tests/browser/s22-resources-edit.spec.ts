/**
 * Session 22, Alfian's request of 5 December 2026 ("Add mawlid diyaul lami to resources, remove the
 * memorisation excercises from resources"), in Chromium and WebKit on the production bundle: the
 * Resources list shows the Mawlid section between "Du'ā` & Ażkār" and "Islamic Seasons", its item
 * opens in the slides viewer, and the two Interactive Learning Guides are gone. The page is served
 * by the bundle's in-memory bridge (`__REVAMP_MEMORY_PAGES__`).
 */
import { readFileSync } from "node:fs";
import { test, expect } from "../harness/fixtures";
import { serveContentImages } from "../harness/pages";
import type { MenuNode, PageNode } from "../../src/config/schema";
import { RESOURCES_LIST_ID, seedConfig } from "../../src/config/seed";
import { findNode } from "../../src/nav/model";
import { jsonUrl } from "../../src/pages/url";

const DOA_JSON = readFileSync("tests/fixtures/revamp/doa-before-studying.format-json.json", "utf8");
const TITLE = "No PRD criterion: Alfian's request, 5 December 2026";
const MAWLID_URL = "https://www.revamp.sg/ad-diya-ul-lami";

const sections = () => (findNode(seedConfig().resources, RESOURCES_LIST_ID) as MenuNode).children as MenuNode[];
const mawlid = () => sections().flatMap((s) => s.children).find((n) => (n as PageNode).url === MAWLID_URL) as PageNode;

test(`${TITLE}: the Resources list shows Mawlid between Du'ā\` & Ażkār and Islamic Seasons, its item opens as slides, and no Interactive Learning Guide is listed`, async ({ page }) => {
  await serveContentImages(page);
  const table = { [jsonUrl(MAWLID_URL)]: { status: 200, contentType: "application/json;charset=utf-8", body: DOA_JSON } };
  await page.addInitScript((t) => {
    (window as unknown as { __REVAMP_MEMORY_PAGES__?: unknown }).__REVAMP_MEMORY_PAGES__ = t;
  }, table);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail-entry="resources"]').click();
  const view = page.locator('.outlet [data-view="resources"]');
  await expect(view).toBeVisible();
  await expect(view.locator('[data-group-depth="1"] > h2[data-group-title]')).toHaveText(["Du'ā` & Ażkār", "Mawlid", "Islamic Seasons"]);
  await expect(view.locator('.list-row[data-label*="Interactive Learning Guide"]')).toHaveCount(0);
  const item = mawlid();
  const row = view.locator(`[data-group-depth="1"]:nth-of-type(2) .list-row[data-node-id="${item.id}"]`);
  await expect(row).toHaveCount(1);
  await row.click();
  await expect(page.locator('[data-page-state="slides"]')).toBeVisible();
  await expect(page.locator("[data-crumb]")).toHaveText(["Home", "Resources", item.label]);
});
