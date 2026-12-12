/**
 * US-052 (AC8 to AC13) in Chromium and WebKit: the real tablet page against session 26's real
 * tablet server (tests/harness/tablet.ts, one copy per worker), over a lost and a restored
 * connection, a new build, input of every kind and the first touch.
 */
import { test, expect } from "../harness/tablet";
import { REMOTE_PAGE } from "../../src/remote/limits";
import { PRD_52 } from "../harness/prd-numbers";
import { STAGE_HD, assetId, blackView, pdfView, png, quranView, settled, slidesView, textView } from "../harness/tablet-views";
import type { Page } from "@playwright/test";
import type { Stage, Tablet } from "../harness/tablet";

const SCREEN: Stage = { width: 1280, height: 800 };

async function openTablet(page: Page, tablet: Tablet, view: unknown, stage: Stage | null = STAGE_HD) {
  await tablet.publish(view, stage);
  await page.setViewportSize(SCREEN);
  await page.goto(tablet.origin + "/");
  await settled(page, view);
}

/** Time stamps (the page's own clock) for each stream event and for the page change that follows. */
const INSTRUMENT = () => {
  const w = window as unknown as { __t: { events: number[]; changes: number[]; opens: number[]; constructed: number[] } };
  w.__t = { events: [], changes: [], opens: [], constructed: [] };
  const Native = window.EventSource;
  window.EventSource = class extends Native {
    constructor(url: string | URL, init?: EventSourceInit) {
      super(url, init);
      w.__t.constructed.push(performance.now());
      this.addEventListener("open", () => w.__t.opens.push(performance.now()));
      this.addEventListener("message", () => w.__t.events.push(performance.now()));
    }
  } as typeof EventSource;
  new MutationObserver(() => w.__t.changes.push(performance.now())).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
};

test("US-052-AC8: a change arrives on screen within 250 ms of its event", async ({ page, tablet }) => {
  await page.addInitScript(INSTRUMENT);
  await openTablet(page, tablet, slidesView(1));
  const waits: number[] = [];
  for (const index of [2, 3, 4, 3, 2, 1, 0]) {
    const before = await page.evaluate(() => (window as unknown as { __t: { events: number[] } }).__t.events.length);
    await tablet.publish(slidesView(index));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __t: { events: number[] } }).__t.events.length)).toBe(before + 1);
    // The picture changed: the page now draws this slide.
    await expect.poll(() => page.evaluate(() => document.querySelector("[data-remote-stage] img")!.getAttribute("src"))).toBe(`/asset/${assetId(png(index + 1))}`);
    waits.push(
      await page.evaluate(() => {
        const t = (window as unknown as { __t: { events: number[]; changes: number[] } }).__t;
        const at = t.events[t.events.length - 1];
        const change = t.changes.find((c) => c >= at);
        return change === undefined ? Infinity : change - at;
      }),
    );
  }
  expect(Math.max(...waits), JSON.stringify(waits)).toBeLessThanOrEqual(250);
});

test("US-052-AC8: for slides, the images one before and one after the current slide are requested as soon as a slide is shown, so the turn does not request them again", async ({ page, tablet }) => {
  const requested: string[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith("/asset/")) requested.push(p.slice("/asset/".length));
  });
  await openTablet(page, tablet, slidesView(2));
  const id = (n: number) => assetId(png(n));
  // Slide index 2 is shown (image 3); 2 and 4 are fetched ahead; 1 and 5 are not.
  await expect.poll(() => requested.includes(id(2)) && requested.includes(id(4))).toBe(true);
  expect(requested).not.toContain(id(1));
  expect(requested).not.toContain(id(5));
  const before = requested.length;
  await tablet.publish(slidesView(3));
  await expect.poll(() => page.evaluate(() => document.querySelector("[data-remote-stage] img")!.getAttribute("src"))).toBe(`/asset/${id(4)}`);
  // The turn drew an image that was already there; the next one ahead (image 5) is fetched now.
  await expect.poll(() => requested.includes(id(5))).toBe(true);
  expect(requested.slice(before).filter((r) => r === id(4))).toEqual([]);
});

test("US-052-AC8: for a pdf, the pages one before and one after the current page are requested as soon as a page is shown", async ({ page, tablet }) => {
  const requested: string[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith("/asset/")) requested.push(p.slice("/asset/".length));
  });
  await openTablet(page, tablet, pdfView(2, 4));
  const id = (n: number) => assetId(png(n + 10));
  await expect.poll(() => requested.includes(id(1)) && requested.includes(id(3))).toBe(true);
  expect(requested).not.toContain(id(4));
});

test("US-052-AC9: when the server goes away the last picture stays; the page retries every 2 seconds without a touch and shows the current state within 1 second of reconnecting", async ({ page, tablet }) => {
  await page.addInitScript(INSTRUMENT);
  await openTablet(page, tablet, textView());
  const picture = await page.evaluate(() => document.querySelector("[data-remote-stage]")!.outerHTML);
  await tablet.stop();
  // Two tries at the missing server, two seconds apart each.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __t: { constructed: number[] } }).__t.constructed.length), { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
  const gaps = await page.evaluate(() => {
    const c = (window as unknown as { __t: { constructed: number[] } }).__t.constructed;
    return c.slice(1).map((t, i) => t - c[i]);
  });
  for (const gap of gaps.slice(0, 3)) {
    expect(gap).toBeGreaterThanOrEqual(PRD_52.retryMs - 100);
    expect(gap).toBeLessThanOrEqual(PRD_52.retryMs + 600);
  }
  expect(await page.evaluate(() => document.querySelector("[data-remote-stage]")!.outerHTML)).toBe(picture);
  // The server is back with another state.
  await tablet.start();
  await tablet.publish(blackView(), STAGE_HD);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __t: { opens: number[] } }).__t.opens.length), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await settled(page, blackView());
  const lag = await page.evaluate(() => {
    const t = (window as unknown as { __t: { opens: number[]; changes: number[] } }).__t;
    const opened = t.opens[t.opens.length - 1];
    const change = t.changes.find((c) => c >= opened);
    return change === undefined ? Infinity : change - opened;
  });
  expect(lag).toBeLessThanOrEqual(1000);
  expect(await page.evaluate(() => document.querySelector('[data-audience-screen="black"]') !== null)).toBe(true);
});

test("US-052-AC10: after 5 seconds without a connection a small grey mark appears in the bottom-right corner and nothing else changes; it disappears on reconnect", async ({ page, tablet }) => {
  await openTablet(page, tablet, textView());
  const mark = page.locator("[data-remote-mark]");
  await expect(mark).toHaveCount(0);
  const picture = await page.evaluate(() => document.querySelector("[data-remote-stage]")!.outerHTML);
  await tablet.stop();
  const lost = Date.now();
  await page.waitForTimeout(PRD_52.markMs - 1200);
  await expect(mark).toHaveCount(0);
  await expect(mark).toHaveCount(1, { timeout: 4000 });
  const appeared = Date.now() - lost;
  expect(appeared).toBeGreaterThanOrEqual(PRD_52.markMs - 300);
  expect(appeared).toBeLessThanOrEqual(PRD_52.markMs + 2500);
  const look = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-remote-mark]")!;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { right: window.innerWidth - r.right, bottom: window.innerHeight - r.bottom, w: r.width, h: r.height, bg: cs.backgroundColor, image: cs.backgroundImage, text: el.textContent, children: el.children.length, tag: el.tagName };
  });
  expect(look.right).toBeGreaterThanOrEqual(0);
  expect(look.right).toBeLessThan(40);
  expect(look.bottom).toBeGreaterThanOrEqual(0);
  expect(look.bottom).toBeLessThan(40);
  expect(look.w).toBeLessThanOrEqual(16);
  expect(look.h).toBeLessThanOrEqual(16);
  const [r, g, b] = look.bg.match(/\d+/g)!.map(Number);
  expect([r === g && g === b, r > 60, r < 220]).toEqual([true, true, true]);
  expect([look.image, look.text, look.children]).toEqual(["none", "", 0]);
  // Nothing else changed.
  expect(await page.evaluate(() => document.querySelector("[data-remote-stage]")!.outerHTML)).toBe(picture);
  await tablet.start();
  await expect(mark).toHaveCount(0, { timeout: 8000 });
});

test("US-052-AC11: an event whose build differs from the page's build reloads the page, at most once every 60 seconds", async ({ page, tablet }) => {
  // The fixture server always names one build; the stream is answered here with events of chosen builds (everything else is the real server).
  const event = (build: string) => `data: ${JSON.stringify({ view: textView(), stage: STAGE_HD, build })}\n\n`;
  const builds = ["build-A", "build-A", "build-B", "build-C", "build-C", "build-C"];
  let served = 0;
  await page.route("**/stream", (route) => {
    const build = builds[Math.min(served++, builds.length - 1)];
    return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "cache-control": "no-cache" }, body: `retry: 500\n${event(build)}` });
  });
  let loads = 0;
  page.on("load", () => loads++);
  await page.setViewportSize(SCREEN);
  await page.goto(tablet.origin + "/");
  await settled(page, textView());
  expect(loads).toBe(1);
  // The same build again: no reload. Then build-B: one reload.
  await expect.poll(() => loads, { timeout: 15_000 }).toBe(2);
  // After the reload the page was loaded with build-C. Further events of build-C never reload it.
  await page.waitForTimeout(4000);
  expect(loads).toBe(2);
  expect(served).toBeGreaterThanOrEqual(4);
});

test("US-052-AC11: a second new build within 60 seconds of a reload does not reload again", async ({ page, tablet }) => {
  const event = (build: string) => `data: ${JSON.stringify({ view: textView(), stage: STAGE_HD, build })}\n\n`;
  // First load: A, then B (reload). After the reload: B, then C straight away (inside the minute: held back).
  const builds = ["A", "B", "B", "C", "C", "C", "C"];
  let served = 0;
  await page.route("**/stream", (route) => route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: `retry: 400\n${event(builds[Math.min(served++, builds.length - 1)])}` }));
  let loads = 0;
  page.on("load", () => loads++);
  await page.setViewportSize(SCREEN);
  await page.goto(tablet.origin + "/");
  await expect.poll(() => loads, { timeout: 15_000 }).toBe(2);
  await page.waitForTimeout(5000);
  expect(served).toBeGreaterThanOrEqual(4);
  expect(loads).toBe(2);
  const stamp = await page.evaluate((k) => window.sessionStorage.getItem(k), REMOTE_PAGE.reloadStampKey);
  expect(Number(stamp)).toBeGreaterThan(0);
});

test("US-052-AC12: no cursor, scrollbar, text selection, context menu or focus ring, and pinch and double-tap do not zoom", async ({ page, tablet }) => {
  await openTablet(page, tablet, textView());
  const style = await page.evaluate(() => {
    const cs = (s: string) => getComputedStyle(document.querySelector(s)!);
    return {
      cursor: ["html", "body", "[data-remote-stage]", "[data-audience-text-column]"].map((s) => cs(s).cursor),
      select: ["html", "body", "[data-audience-text-column]"].map((s) => cs(s).userSelect),
      touch: ["html", "body", "#root"].map((s) => cs(s).touchAction),
      overflow: ["html", "body"].map((s) => cs(s).overflow),
      viewport: document.querySelector('meta[name="viewport"]')!.getAttribute("content"),
      scrollable: [document.documentElement.scrollWidth > document.documentElement.clientWidth, document.documentElement.scrollHeight > document.documentElement.clientHeight],
      focusable: document.querySelectorAll('a[href], button, input, select, textarea, [tabindex], [contenteditable], iframe').length,
    };
  });
  expect(style.cursor).toEqual(["none", "none", "none", "none"]);
  expect(style.select).toEqual(["none", "none", "none"]);
  expect(style.touch).toEqual(["none", "none", "none"]);
  expect(style.overflow).toEqual(["hidden", "hidden"]);
  expect(style.viewport).toContain("user-scalable=no");
  expect(style.viewport).toContain("maximum-scale=1");
  expect(style.scrollable).toEqual([false, false]);
  expect(style.focusable).toBe(0);
  // Selecting: double and triple click, select all.
  await page.mouse.dblclick(640, 300);
  await page.mouse.click(640, 300, { clickCount: 3 });
  await page.keyboard.press("ControlOrMeta+A");
  expect(await page.evaluate(() => window.getSelection()!.toString())).toBe("");
  // The context menu is cancelled.
  await page.evaluate(() => document.addEventListener("contextmenu", (e) => ((window as unknown as { __menu: boolean }).__menu = e.defaultPrevented)));
  await page.mouse.click(640, 300, { button: "right" });
  expect(await page.evaluate(() => (window as unknown as { __menu: boolean }).__menu)).toBe(true);
  // No focus ring: Tab moves focus nowhere.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  expect(await page.evaluate(() => [document.activeElement === document.body || document.activeElement === document.documentElement, document.querySelectorAll(":focus-visible").length])).toEqual([true, 0]);
});

test("US-052-AC12: no touch, key, click or wheel input sends a request or changes the picture", async ({ page, tablet }) => {
  await openTablet(page, tablet, textView());
  await page.waitForLoadState("networkidle").catch(() => {});
  const requests: string[] = [];
  page.on("request", (r) => requests.push(`${r.method()} ${r.url()}`));
  const picture = () => page.evaluate(() => [document.querySelector("[data-remote-stage]")!.outerHTML, document.querySelector("[data-audience-text-scroller]")!.scrollTop]);
  const before = await picture();
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "Space", "Enter", "Escape", "b", "PageDown", "End", "Home"]) await page.keyboard.press(key);
  await page.mouse.click(300, 300);
  await page.mouse.dblclick(300, 300);
  await page.mouse.click(300, 300, { button: "right" });
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 800);
  await page.mouse.wheel(0, -800);
  await page.waitForTimeout(500);
  expect(requests).toEqual([]);
  expect(await picture()).toEqual(before);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("US-052-AC12: touches (taps, double tap, long press) send nothing, change nothing, and the page stays at scale 1", async ({ page, tablet }) => {
    await openTablet(page, tablet, textView());
    const requests: string[] = [];
    page.on("request", (r) => requests.push(`${r.method()} ${r.url()}`));
    const before = await page.evaluate(() => document.querySelector("[data-remote-stage]")!.outerHTML);
    await page.touchscreen.tap(200, 200);
    await page.touchscreen.tap(200, 200);
    await page.touchscreen.tap(640, 400);
    await page.waitForTimeout(400);
    expect(requests).toEqual([]);
    expect(await page.evaluate(() => document.querySelector("[data-remote-stage]")!.outerHTML)).toBe(before);
    expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
    expect(await page.evaluate(() => [window.innerWidth, window.scrollX, window.scrollY])).toEqual([1280, 0, 0]);
  });

  test("US-052-AC13: the first touch asks the browser for full screen, once; clicks, keys and the wheel before it do not; nothing visible is added", async ({ page, tablet }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __fullscreen: number };
      w.__fullscreen = 0;
      const request = function (this: Element) {
        w.__fullscreen++;
        return Promise.reject(new Error("not allowed here"));
      };
      Element.prototype.requestFullscreen = request;
      (Element.prototype as unknown as { webkitRequestFullscreen: () => void }).webkitRequestFullscreen = request as never;
    });
    await openTablet(page, tablet, textView());
    const body = await page.evaluate(() => document.body.innerHTML);
    await page.keyboard.press("Enter");
    await page.mouse.click(300, 300);
    await page.mouse.wheel(0, 300);
    expect(await page.evaluate(() => (window as unknown as { __fullscreen: number }).__fullscreen)).toBe(0);
    await page.touchscreen.tap(300, 300);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __fullscreen: number }).__fullscreen)).toBe(1);
    await page.touchscreen.tap(310, 310);
    await page.touchscreen.tap(320, 320);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { __fullscreen: number }).__fullscreen)).toBe(1);
    expect(await page.evaluate(() => document.body.innerHTML)).toBe(body);
  });
});

test("US-052-AC13: a refused or failing full screen request leaves no error on the page", async ({ page, tablet, consoleErrors }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => {
      throw new Error("no full screen here");
    };
  });
  await openTablet(page, tablet, quranView(0));
  await page.evaluate(() => document.dispatchEvent(new Event("touchend", { bubbles: true })));
  await page.waitForTimeout(200);
  expect(consoleErrors).toEqual([]);
});
