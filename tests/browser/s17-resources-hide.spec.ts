// Session 17, Alfian's request of 4 December 2026: the Resources view's seeded hide selectors
// (config `resourcesSite.hideSelectors`) against the real https://www.revamp.sg/resources page,
// fetched on 4 December 2026 and kept as `tests/fixtures/revamp/resources.noscript.html` (its
// <script> elements removed so the fixture runs nothing; nothing else changed). The same script
// builder as the Sunnah view (`src/sunnah/stylesheet.ts`), in both engines. How the real page
// looks in the installed app is a manual check (docs/MANUAL-CHECKS.md, session 17).
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { test, expect } from "../harness/fixtures";
import { seedConfig } from "../../src/config/seed";
import { buildInjectScript } from "../../src/sunnah/stylesheet";

const ORIGIN = "https://www.revamp.test";
const FIXTURE = readFileSync("tests/fixtures/revamp/resources.noscript.html", "utf8");

async function serve(page: Page) {
  await page.route(`${ORIGIN}/**`, (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: FIXTURE }));
}

/** For each selector: how many elements match, and how many of them are not displayed. */
const hidden = (page: Page, selectors: string[]) =>
  page.evaluate((list) => list.map((s) => {
    const all = Array.from(document.querySelectorAll(s));
    return { s, matched: all.length, hidden: all.filter((el) => getComputedStyle(el).display === "none").length };
  }), selectors);

const shown = (page: Page, selectors: string[]) =>
  page.evaluate((list) => list.map((s) => {
    const el = document.querySelector(s);
    return el ? getComputedStyle(el).display !== "none" : false;
  }), selectors);

/** The library itself: its heading, the search area, the hero and the category sections. */
const KEEP = [".rr-library", ".rr-search-area", ".rr-library-heading", ".rr-category", ".Main"];
/** Selectors in the seed that the fetched HTML holds (the cookie banner is added by Squarespace's script). */
const IN_HTML = [".Header", ".Mobile", ".Footer", ".sqs-announcement-bar-dropzone"];

test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the seeded selectors hide the site's header, mobile bar and overlay, footer and announcement bar of the real page, and keep the library", async ({ page }) => {
  // The real page asks for its stylesheets, fonts and images from Squarespace hosts, which the test
  // harness blocks, so console errors are expected here and not checked.
  const selectors = seedConfig().resourcesSite.hideSelectors;
  expect(selectors).toEqual(expect.arrayContaining(IN_HTML));
  await serve(page);
  const script = buildInjectScript(selectors);
  await page.addInitScript(script);
  await page.goto(`${ORIGIN}/resources`);
  await page.evaluate(script); // after the load, as the native side does
  for (const r of await hidden(page, IN_HTML)) {
    expect(r.matched, r.s).toBeGreaterThan(0);
    expect(r.hidden, r.s).toBe(r.matched);
  }
  expect(await shown(page, KEEP)).toEqual(KEEP.map(() => true));
});

test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: without the script the same chrome is shown (the check above is not empty)", async ({ page }) => {
  await serve(page);
  await page.goto(`${ORIGIN}/resources`);
  for (const r of await hidden(page, IN_HTML)) {
    expect(r.matched, r.s).toBeGreaterThan(0);
    expect(r.hidden, r.s).toBeLessThan(r.matched);
  }
});
