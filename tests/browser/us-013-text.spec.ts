/**
 * The real text view in Chromium and WebKit, on the production bundle:
 * US-013-AC3 (Arabic set right-to-left in the Arabic font), US-049-AC1/AC3 on the real view
 * (accepted review finding: point at the real view), US-014-AC2 (the hostile page runs nothing)
 * and US-011-AC1 (the page never requests the site itself: the bridge does).
 */
import { readFileSync } from "node:fs";
import { test, expect } from "../harness/fixtures";
import { autoPageItem, openReadItem, serveContentImages, servePage } from "../harness/pages";
import { CONTENT_IMAGE_HOST } from "../../src/pages/url";

const TEXT_ONLY = readFileSync("tests/fixtures/pages/text-only.format-json.json", "utf8");
const HOSTILE = readFileSync("tests/fixtures/pages/hostile.format-json.json", "utf8");
const LONG = "In the name of Allah, the Most Gracious, the Most Merciful. ".repeat(40);

async function openText(page: import("@playwright/test").Page, body: string, width = 1280, height = 800) {
  const item = autoPageItem();
  await servePage(page, item.url, body);
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await openReadItem(page, item.label);
  await expect(page.locator('[data-page-state="text"]')).toBeVisible();
  return item;
}

test("US-013-AC3: Arabic runs compute to direction rtl in the Arabic font", async ({ page, consoleErrors }) => {
  await openText(page, TEXT_ONLY);
  const arabic = page.locator('[data-text-body] span[lang="ar"]').first();
  await expect(arabic).toBeVisible();
  const style = await arabic.evaluate((el) => ({ dir: getComputedStyle(el).direction, font: getComputedStyle(el).fontFamily }));
  expect(style.dir).toBe("rtl");
  expect(style.font).toContain("Scheherazade New");
  // The bundled face is loaded, and the run is drawn with it: the same text set in the fallback
  // alone measures differently.
  const drawn = await arabic.evaluate(async (el) => {
    await document.fonts.ready;
    const faces = Array.from(document.fonts).filter((f) => f.family.replace(/"/g, "") === "Scheherazade New");
    const width = (family: string) => {
      const probe = el.cloneNode(true) as HTMLElement;
      probe.style.fontFamily = family;
      probe.style.position = "absolute";
      probe.style.whiteSpace = "nowrap";
      el.parentElement!.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    };
    const asShown = width(getComputedStyle(el).fontFamily);
    return { loaded: faces.some((f) => f.status === "loaded"), differsFromFallback: Math.abs(asShown - width("serif")) > 1 };
  });
  expect(drawn).toEqual({ loaded: true, differsFromFallback: true });
  expect(consoleErrors).toEqual([]);
});

test("US-049-AC1: at 1024x600 the real text view keeps A−, A+ and Send to screen reachable", async ({ page }) => {
  await openText(page, TEXT_ONLY, 1024, 600);
  for (const name of ["Smaller text", "Larger text", "Send to screen"]) {
    const box = (await page.getByRole("button", { name }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1024);
    expect(box.y + box.height).toBeLessThanOrEqual(600);
  }
});

test("US-049-AC3: at 1920x1080 lines of the real text view stay at or under 780 px", async ({ page }) => {
  await openText(page, TEXT_ONLY, 1920, 1080);
  await page.getByRole("button", { name: "Smaller text" }).click();
  await page.getByRole("button", { name: "Smaller text" }).click();
  await page.getByRole("button", { name: "Smaller text" }).click();
  const lines = await page.locator("[data-text-body]").evaluate((el, text) => {
    el.querySelector("p")!.textContent = text;
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
    return { widest: Math.max(...rects.map((r) => r.width)), count: rects.length, column: el.closest("[data-host-text-column]")!.getBoundingClientRect().width };
  }, LONG);
  expect(lines.count).toBeGreaterThan(3);
  expect(lines.widest).toBeLessThanOrEqual(780);
  expect(lines.column).toBeLessThanOrEqual(780);
});

test("US-014-AC2: the hostile page in the app runs no script and keeps no handler", async ({ page }) => {
  await serveContentImages(page);
  await openText(page, HOSTILE);
  const body = page.locator("[data-text-body]");
  await expect(body).toContainText("Tap this link");
  // Hover and click everything the page could have wired.
  await body.locator("*").evaluateAll((els) => els.forEach((e) => (e as HTMLElement).click()));
  await body.hover();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __revampSentinel?: unknown }).__revampSentinel)).toBeUndefined();
  const attrs = await body.evaluate((el) => Array.from(el.querySelectorAll("*")).flatMap((e) => Array.from(e.attributes).map((a) => `${e.localName}[${a.name}]`)));
  expect(attrs.filter((a) => /\[on|\[style|\[href|\[srcdoc/.test(a))).toEqual([]);
  expect(await body.locator("script, iframe, object, svg, form, a, style").count()).toBe(0);
});

test("US-011-AC1: opening a page makes no request from the page to the site", async ({ page, blocked }) => {
  const item = await openText(page, TEXT_ONLY);
  await page.waitForTimeout(300);
  const site = new URL(item.url).hostname;
  expect(blocked.filter((u) => new URL(u).hostname === site)).toEqual([]);
  expect(blocked.filter((u) => new URL(u).hostname !== CONTENT_IMAGE_HOST && !/fonts\.g/.test(u))).toEqual([]);
});

test("US-014-AC2: the hostile page sent to the audience runs no script there either", async ({ page, context }) => {
  await serveContentImages(page);
  await openText(page, HOSTILE);
  await page.getByRole("button", { name: "Send to screen" }).click();
  const snap = await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());
  const audience = await context.newPage();
  await audience.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = { ...(s as object), idleScreen: "revamp" };
  }, snap);
  await audience.goto("/audience.html");
  await expect(audience.locator('[data-audience-screen="live"]')).toBeVisible();
  await expect(audience.locator("body")).toContainText("Tap this link");
  await audience.locator("body").click();
  await audience.waitForTimeout(300);
  expect(await audience.evaluate(() => (window as unknown as { __revampSentinel?: unknown }).__revampSentinel)).toBeUndefined();
  expect(await audience.locator("script:not([src]), iframe, object, svg, form, a").count()).toBe(0);
});
