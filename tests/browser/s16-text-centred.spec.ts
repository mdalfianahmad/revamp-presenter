/**
 * Session 16, in Chromium and WebKit on the production bundle. No PRD criterion: Alfian's request
 * of 4 December 2026 ("Text-only pages: centre the text like the revamp.sg pages themselves do").
 * The live page (revamp.sg/sayyidul-istighfar, checked 4 December 2026) sets its title, Arabic,
 * transliteration and translation blocks `text-align:center`. The host text view and the
 * audience text renderer centre the same blocks from one shared stylesheet, by CSS alone: the
 * text is shown exactly as stored (PRD "Text rule") and Arabic still reads right to left.
 * Fixture: READ/NOR item 9 as captured from the live site (tests/fixtures/revamp/).
 */
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import { readItems } from "../harness/pages";
import type { PageNode } from "../../src/config/schema";
import { jsonUrl } from "../../src/pages/url";

const N = "No PRD criterion: Alfian's request, 4 December 2026 — text pages centred";
const SAYYIDUL_JSON = readFileSync("tests/fixtures/revamp/sayyidul-istighfar.format-json.json", "utf8");
const item9 = () => readItems()[8] as PageNode;
const BLOCKS = "h1, h2, h3, h4, h5, h6, p, li, blockquote";
const HOST = "[data-text-body]";
const AUDIENCE = "[data-audience-text-column]";

async function openItemNine(page: Page) {
  const table = { [jsonUrl(item9().url)]: { status: 200, contentType: "application/json;charset=utf-8", body: SAYYIDUL_JSON } };
  await page.addInitScript((t) => {
    (window as unknown as { __REVAMP_MEMORY_PAGES__?: unknown }).__REVAMP_MEMORY_PAGES__ = t;
  }, table);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "REVAMP" }).click();
  await page.getByRole("button", { name: "READ" }).click();
  await page.locator(`[data-view="list"] [data-label="${item9().label}"]`).click();
  await expect(page.locator('[data-page-state="text"]')).toBeVisible();
}

async function sendAndOpenAudience(page: Page, context: BrowserContext): Promise<Page> {
  await page.getByRole("button", { name: "Send to screen" }).click();
  const sent = await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());
  const audience = await context.newPage();
  await audience.setViewportSize({ width: 1280, height: 720 });
  await audience.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = { ...(s as object), idleScreen: "revamp" };
  }, sent);
  await audience.goto("/audience.html");
  await expect(audience.locator('[data-audience-kind="text"]')).toBeVisible();
  return audience;
}

/** Every text block under `root`: its tag, computed alignment and text. */
const blocks = (page: Page, root: string) =>
  page.evaluate(
    ([r, sel]) =>
      Array.from(document.querySelector(r)!.querySelectorAll<HTMLElement>(sel)).map((el) => ({
        tag: el.localName,
        align: getComputedStyle(el).textAlign,
        text: el.textContent,
      })),
    [root, BLOCKS] as const,
  );

/** The same blocks of the page as stored in the fixture (before sanitising), text only. */
const storedBlocks = (page: Page) =>
  page.evaluate(
    ([json, sel]) => {
      const doc = new DOMParser().parseFromString((JSON.parse(json) as { mainContent: string }).mainContent, "text/html");
      return Array.from(doc.body.querySelectorAll(sel)).map((el) => ({ tag: el.localName, text: el.textContent }));
    },
    [SAYYIDUL_JSON, BLOCKS] as const,
  );

/** Direction of the Arabic runs under `root`. */
const arabicDirections = (page: Page, root: string) =>
  page.evaluate((r) => Array.from(document.querySelector(r)!.querySelectorAll('span[lang="ar"]')).map((el) => getComputedStyle(el).direction), root);

test(`${N}: the host text view centres every heading, Arabic, transliteration and translation block`, async ({ page, consoleErrors }) => {
  await openItemNine(page);
  const shown = await blocks(page, HOST);
  expect(shown.length).toBeGreaterThan(3);
  expect(shown.map((b) => b.tag)).toEqual(expect.arrayContaining(["h1", "h2", "p"]));
  expect(shown.filter((b) => b.align !== "center")).toEqual([]);
  // Centring does not flip the direction: Arabic runs still read right to left.
  const dirs = await arabicDirections(page, HOST);
  expect(dirs.length).toBeGreaterThan(0);
  expect(dirs.every((d) => d === "rtl")).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test(`${N}: the audience screen centres the same blocks of the sent page`, async ({ page, context, consoleErrors }) => {
  await openItemNine(page);
  const audience = await sendAndOpenAudience(page, context);
  const shown = await blocks(audience, AUDIENCE);
  expect(shown.map((b) => b.tag)).toEqual((await blocks(page, HOST)).map((b) => b.tag));
  expect(shown.filter((b) => b.align !== "center")).toEqual([]);
  const dirs = await arabicDirections(audience, AUDIENCE);
  expect(dirs.length).toBeGreaterThan(0);
  expect(dirs.every((d) => d === "rtl")).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test(`${N}: centred text is the stored text, block for block, on the host and the audience screen`, async ({ page, context }) => {
  await openItemNine(page);
  const stored = await storedBlocks(page);
  expect(stored.length).toBeGreaterThan(3);
  const host = await blocks(page, HOST);
  expect(host.map(({ tag, text }) => ({ tag, text }))).toEqual(stored);
  const audience = await sendAndOpenAudience(page, context);
  const shown = await blocks(audience, AUDIENCE);
  expect(shown.map(({ tag, text }) => ({ tag, text }))).toEqual(stored);
});
