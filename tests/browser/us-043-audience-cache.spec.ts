/**
 * US-043-AC5 on the AUDIENCE WINDOW, in Chromium and WebKit, on the production bundle (session 11).
 *
 * The host page prepares the cache for the fixture page, the network goes away, the host opens
 * the page and sends it. For each of the 9 slides (the host steps with the control bar's Next),
 * the state the host published is given to a separate audience page (`audience.html`, its own
 * browser context, the network blocked as in every test here), exactly as the audience window
 * receives it. The audience page must decode that slide's own cached picture (pixel check of a
 * different colour per slide), and nothing may ask the website for an image.
 *
 * Also: with nothing cached and the network up the audience shows the website image, and a slide
 * image that is neither cached nor reachable shows the slide placeholder, not a broken image.
 */
import { readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../harness/fixtures";
import { autoPageItem, openReadItem } from "../harness/pages";
import { decodePng, solidPngDataUrl } from "../harness/png";
import { jsonUrl, CONTENT_IMAGE_HOST } from "../../src/pages/url";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { fillMessage } from "../../src/slides/strings";
import { userMessage } from "../../src/log/errors";

const DOA_JSON = readFileSync("tests/fixtures/revamp/doa-before-studying.format-json.json", "utf8");

/** The fixture page's slide image URLs: the distinct `src` addresses on the content image host, in page order. */
function slideUrls(): string[] {
  const { mainContent } = JSON.parse(DOA_JSON) as { mainContent: string };
  const found = [...mainContent.matchAll(/\ssrc="(https:\/\/images\.squarespace-cdn\.com\/[^"]+)"/g)].map((m) => m[1]);
  return [...new Set(found)];
}

/** Slide `i` is a different solid colour, so a test can tell which slide it is looking at. */
const colour = (i: number): [number, number, number] => [20 + i * 25, 90, 200 - i * 20];
const WEBSITE: [number, number, number] = [240, 240, 10];

const AUDIENCE_IMG = '[data-audience-screen="live"][data-audience-kind="slides"] img';

/** The audience page in its own context, given `state` as the audience window receives it. */
async function audienceShowing(browser: Browser, state: unknown, website?: Buffer) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const requests: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "data:" || url.protocol === "blob:" || url.hostname === "127.0.0.1" || url.hostname === "localhost") return route.continue();
    requests.push(url.href);
    if (website && url.hostname === CONTENT_IMAGE_HOST) return route.fulfill({ status: 200, contentType: "image/png", body: website });
    // No network: the request fails as it does offline ("blockedbyclient" would not fire the
    // image's error event in WebKit, which no venue network does).
    return route.abort("internetdisconnected");
  });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, state);
  await page.goto("/audience.html");
  return { page, requests, close: () => context.close() };
}

/** What the audience page shows at the centre of its screen, once the slide image has decoded (a screenshot pixel). */
async function audiencePixel(page: Page) {
  const img = page.locator(AUDIENCE_IMG);
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(160);
  return decodePng(await page.screenshot()).pixel(640, 360);
}

const published = (page: Page) => page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot());

async function seedHost(page: Page, images: Record<string, unknown>) {
  const item = autoPageItem();
  const pages = { [jsonUrl(item.url)]: { status: 200, contentType: "application/json;charset=utf-8", body: DOA_JSON } };
  await page.addInitScript(
    ({ pages: p, images: im }) => {
      const w = window as unknown as Record<string, unknown>;
      w.__REVAMP_MEMORY_PAGES__ = p;
      w.__REVAMP_MEMORY_IMAGES__ = im;
    },
    { pages, images },
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  return item;
}

const sendButton = (page: Page) => page.locator("[data-send-to-screen]").getByRole("button", { name: PRESENTING_STRINGS.send });
const liveNext = (page: Page) => page.locator(`[data-control-bar] button[aria-label="${PRESENTING_STRINGS.bar.next}"]`);

test("US-043-AC5: audience window: with the network blocked and a prepared cache, the audience page shows all 9 slides from the cache in both engines", async ({ page, browser, blocked, consoleErrors }) => {
  const urls = slideUrls();
  expect(urls).toHaveLength(9);
  const images = Object.fromEntries(urls.map((u, i) => [u, { contentType: "image/png", base64: solidPngDataUrl(160, 90, colour(i)).split(",")[1] }]));
  const item = await seedHost(page, images);
  await page.goto("/");
  await page.locator('[data-rail="settings"]').click();
  await page.locator('[data-tab="website"]').click();
  await page.locator("[data-offline-prepare]").click();
  await expect(page.locator("[data-offline-summary]")).toBeVisible();
  await expect(page.locator("[data-offline-last]")).toContainText("9 images");

  // The network is gone: the website answers nothing from now on.
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__REVAMP_MEMORY_PAGES__ = {};
    w.__REVAMP_MEMORY_IMAGES__ = {};
  });
  await page.locator('[data-rail="home"]').click();
  await openReadItem(page, item.label);
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 9");
  await expect(page.locator("[data-saved-copy]")).toContainText("Saved copy from");
  await expect(page.locator("[data-slide-stage] img")).toHaveAttribute("src", /^blob:/);
  await sendButton(page).click();

  for (let i = 0; i < 9; i++) {
    await expect.poll(async () => ((await published(page)) as { live?: { payload?: { index?: number } } }).live?.payload?.index).toBe(i);
    const audience = await audienceShowing(browser, await published(page));
    expect(await audiencePixel(audience.page), `slide ${i + 1}`).toEqual(colour(i));
    await expect(audience.page.locator(AUDIENCE_IMG)).toHaveAttribute("src", /^data:image\/png;base64,/);
    expect(audience.requests, `slide ${i + 1}: the audience page asked the network for nothing`).toEqual([]);
    await audience.close();
    if (i < 8) await liveNext(page).click();
  }
  expect(blocked.filter((u) => u.includes(CONTENT_IMAGE_HOST))).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("US-043-AC5: audience window: with nothing cached and the network up, the audience page shows the website image", async ({ page, browser }) => {
  const website = Buffer.from(solidPngDataUrl(160, 90, WEBSITE).split(",")[1], "base64");
  const item = await seedHost(page, {});
  await page.route(`https://${CONTENT_IMAGE_HOST}/**`, (route) => route.fulfill({ status: 200, contentType: "image/png", body: website }));
  await page.goto("/");
  await openReadItem(page, item.label);
  await expect(page.locator("[data-slide-counter]")).toHaveText("1 / 9");
  await sendButton(page).click();
  await expect.poll(async () => ((await published(page)) as { audience?: string }).audience).toBe("live");
  const state = (await published(page)) as { live: { payload: Record<string, unknown> } };
  expect(state.live.payload).toEqual({ images: slideUrls(), index: 0 });
  const audience = await audienceShowing(browser, state, website);
  expect(await audiencePixel(audience.page)).toEqual(WEBSITE);
  await expect(audience.page.locator(AUDIENCE_IMG)).toHaveAttribute("src", slideUrls()[0]);
  await audience.close();
});

test("US-043-AC5: audience window: a slide image neither cached nor reachable shows the slide placeholder, not a broken image", async ({ browser }) => {
  const urls = slideUrls();
  const cached = solidPngDataUrl(160, 90, colour(0));
  const state = {
    audience: "live",
    live: { kind: "slides", title: "Doa", payload: { images: urls.slice(0, 2), index: 1, sources: [cached, urls[1]] } },
    keyboard: "on",
    idleScreen: "revamp",
  };
  const audience = await audienceShowing(browser, state);
  const placeholder = audience.page.locator('[data-audience-screen="live"] [data-slide-failed]');
  await expect(placeholder).toHaveText(fillMessage(userMessage("SLIDE-IMG"), { n: 2 }));
  await expect(audience.page.locator('[data-audience-screen="live"] img')).toHaveCount(0);
  expect(audience.requests).toEqual([urls[1]]);
  await audience.close();
});
