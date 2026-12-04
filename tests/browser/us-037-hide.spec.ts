// US-037-AC2 and AC6 in both engines: the script built from `sunnah.hideSelectors`
// (`src/sunnah/stylesheet.ts`) hides each selector on every page the surface loads, and hides
// nothing when no selector matches. The native side runs the same script before page scripts
// (`initialization_script`) and after each load (`src-tauri/src/sunnah.rs`); here Playwright's
// init script stands in for the first and `evaluate` for the second. The page is a local
// fixture served for a stand-in host (sunnah.com itself is `[manual]`, US-037-AC7).
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { test, expect } from "../harness/fixtures";
import { buildInjectScript } from "../../src/sunnah/stylesheet";

const ORIGIN = "https://sunnah.test";
const FIXTURES = ["page-1.html", "page-2.html"];

async function serveFixtures(page: Page) {
  // Registered after the harness's block-all route, so it answers first for this host only.
  await page.route(`${ORIGIN}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!FIXTURES.includes(name)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: readFileSync(`tests/fixtures/sunnah/${name}`, "utf8") });
  });
}

const displays = (page: Page, selectors: string[]) =>
  page.evaluate((list) => list.map((s) => {
    const el = document.querySelector(s);
    return el ? getComputedStyle(el).display : "missing";
  }), selectors);

const HIDE = ["nav.topnav", `.banner[data-kind="donate"]`, ".sidePanel", "#footer"];
const KEEP = ["#search", "#q", "#results", ".hadith"];

test("US-037-AC2: the built stylesheet hides each selector on every page load, quotes included", async ({ page, consoleErrors }) => {
  await serveFixtures(page);
  const script = buildInjectScript(HIDE);
  await page.addInitScript(script);
  await page.goto(`${ORIGIN}/page-1.html`);
  await page.evaluate(script); // after the load, as the native side does
  expect(await displays(page, HIDE)).toEqual(["none", "none", "none", "none"]);
  expect((await displays(page, KEEP)).every((d) => d !== "none" && d !== "missing")).toBe(true);
  await page.click("#next");
  await page.waitForURL(`${ORIGIN}/page-2.html`);
  await page.evaluate(script);
  expect(await displays(page, HIDE)).toEqual(["none", "none", "none", "none"]);
  expect(await displays(page, ["#search", "#results", "#h2"])).not.toContain("none");
  expect(await page.locator("style#revamp-presenter-hide").count()).toBe(1);
  expect(consoleErrors).toEqual([]);
});

test("US-037-AC2: a selector the engine cannot parse drops only its own rule", async ({ page, consoleErrors }) => {
  await serveFixtures(page);
  const script = buildInjectScript(["#footer", "::not-a-selector((", ".sidePanel"]);
  await page.addInitScript(script);
  await page.goto(`${ORIGIN}/page-1.html`);
  expect(await displays(page, ["#footer", ".sidePanel"])).toEqual(["none", "none"]);
  expect(consoleErrors).toEqual([]);
});

test("US-037-AC2: an empty selector list hides nothing", async ({ page, consoleErrors }) => {
  await serveFixtures(page);
  await page.addInitScript(buildInjectScript([]));
  await page.goto(`${ORIGIN}/page-1.html`);
  expect(await displays(page, [...HIDE, ...KEEP])).not.toContain("none");
  expect(consoleErrors).toEqual([]);
});

test("US-037-AC6: when no selector matches, the full site is shown and usable, with no error", async ({ page, consoleErrors }) => {
  await serveFixtures(page);
  const script = buildInjectScript(["#no-such-id", ".no-such-class", `a[href="/nowhere"]`]);
  await page.addInitScript(script);
  await page.goto(`${ORIGIN}/page-1.html`);
  await page.evaluate(script);
  expect(await displays(page, [...HIDE, ...KEEP])).not.toContain("none");
  await page.fill("#q", "intention");
  expect(await page.inputValue("#q")).toBe("intention");
  await page.click("#next");
  await page.waitForURL(`${ORIGIN}/page-2.html`);
  await expect(page.locator("#h2")).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
