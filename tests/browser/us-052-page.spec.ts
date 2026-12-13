/**
 * US-052 (AC1 to AC7) in Chromium and WebKit: the real tablet page, served by session 26's real
 * tablet server (tests/harness/tablet.ts: one copy per worker), drawn from states published through
 * the fixture's control port, against the audience page given the same view.
 */
import { test, expect } from "../harness/tablet";
import { decodePng } from "../harness/png";
import { AUDIENCE_REFERENCE } from "../../src/presenting/limits";
import { ALL_VIEWS, ARABIC_TEXT, STAGE_HD, STAGE_SMALL, assetId, differingPixels, imageView, lineIndexes, openAudience, pdfView, png, quranView, quranWords, settled, slidesView, textView } from "../harness/tablet-views";
import type { Page } from "@playwright/test";
import type { Stage, Tablet } from "../harness/tablet";

async function openTablet(page: Page, tablet: Tablet, viewport: Stage, view: unknown, stage: Stage | null) {
  await tablet.publish(view, stage);
  await page.setViewportSize(viewport);
  await page.goto(tablet.origin + "/");
  await settled(page, view);
}

const VIEWPORTS: Stage[] = [
  { width: 1280, height: 800 },
  { width: 800, height: 1280 },
  { width: 2000, height: 1200 },
  { width: 1024, height: 600 },
];

for (const [name, view] of Object.entries(ALL_VIEWS)) {
  test(`US-052-AC1: ${name}: the tablet page and the audience page, in a window the size of the stage, differ in at most 0.1% of pixels`, async ({ browser, tablet }) => {
    const stage = STAGE_SMALL;
    const audience = await (await browser.newContext()).newPage();
    await openAudience(audience, stage, view);
    const expected = await audience.screenshot();
    const tabletPage = await (await browser.newContext()).newPage();
    await openTablet(tabletPage, tablet, stage, view, stage);
    const actual = await tabletPage.screenshot();
    const { differing, total } = differingPixels(expected, actual);
    expect(differing / total, `${differing} of ${total} pixels differ`).toBeLessThanOrEqual(0.001);
    // The picture is not just black: every kind but black and idle none draws something.
    if (name !== "black" && name !== "idle none") {
      const shot = decodePng(actual);
      let lit = 0;
      for (let y = 0; y < shot.height; y += 8) for (let x = 0; x < shot.width; x += 8) if (shot.pixel(x, y).some((c) => c > 20)) lit++;
      expect(lit).toBeGreaterThan(20);
    }
  });
}

test("US-052-AC1: the tablet page mounts the audience window's renderer: its DOM carries the renderer's own markers and no markup of its own for the picture", async ({ page, tablet }) => {
  await openTablet(page, tablet, STAGE_SMALL, textView(), STAGE_SMALL);
  const inside = await page.evaluate(() => {
    const stage = document.querySelector("[data-remote-stage]")!;
    return { children: Array.from(stage.children, (c) => c.getAttribute("data-audience-screen")), kind: stage.querySelector("[data-audience-screen]")!.getAttribute("data-audience-kind") };
  });
  expect(inside).toEqual({ children: ["live"], kind: "text" });
});

for (const vp of VIEWPORTS) {
  test(`US-052-AC2: a 1920x1080 stage on a ${vp.width}x${vp.height} screen keeps 16:9, touches two opposite edges, is centred, on black`, async ({ page, tablet }) => {
    await openTablet(page, tablet, vp, textView(), STAGE_HD);
    const g = await page.evaluate(() => {
      const r = document.querySelector("[data-remote-stage]")!.getBoundingClientRect();
      const s = document.querySelector("[data-audience-screen]")!.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, sw: s.width, sh: s.height, vw: window.innerWidth, vh: window.innerHeight, layoutW: (document.querySelector("[data-remote-stage]") as HTMLElement).offsetWidth, layoutH: (document.querySelector("[data-remote-stage]") as HTMLElement).offsetHeight };
    });
    expect(Math.abs(g.height - (g.width * 9) / 16)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.sw - g.width) + Math.abs(g.sh - g.height)).toBeLessThanOrEqual(2);
    const widthBound = Math.abs(g.left) <= 1 && Math.abs(g.right - g.vw) <= 1;
    const heightBound = Math.abs(g.top) <= 1 && Math.abs(g.bottom - g.vh) <= 1;
    expect(widthBound || heightBound, JSON.stringify(g)).toBe(true);
    // As large as fits: no larger than the screen either way, and never smaller than the screen allows.
    expect(g.width).toBeLessThanOrEqual(g.vw + 1);
    expect(g.height).toBeLessThanOrEqual(g.vh + 1);
    expect(Math.abs((g.left + g.right) / 2 - g.vw / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs((g.top + g.bottom) / 2 - g.vh / 2)).toBeLessThanOrEqual(1);
    // It is laid out at the stage size and only scaled.
    expect([g.layoutW, g.layoutH]).toEqual([STAGE_HD.width, STAGE_HD.height]);
    // The bars are black: the corners of the screen, outside the stage, are #000000.
    const shot = decodePng(await page.screenshot());
    for (const [x, y] of [[0, 0], [g.vw - 1, g.vh - 1], [0, g.vh - 1], [g.vw - 1, 0]]) {
      if (x < g.left || x > g.right || y < g.top || y > g.bottom) expect(shot.pixel(x, y)).toEqual([0, 0, 0]);
    }
  });
}

test("US-052-AC2: the stage's one transform is the only thing that scales: no font size or text width is changed to fit", async ({ page, tablet }) => {
  await openTablet(page, tablet, VIEWPORTS[0], textView(), STAGE_HD);
  const small = await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>("[data-audience-text-column]")!;
    return { font: getComputedStyle(col).fontSize, width: col.offsetWidth, transform: getComputedStyle(document.querySelector("[data-remote-stage]")!).transform };
  });
  await page.setViewportSize({ width: 2000, height: 1200 });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector("[data-remote-stage]")!).transform)).not.toBe(small.transform);
  const big = await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>("[data-audience-text-column]")!;
    return { font: getComputedStyle(col).fontSize, width: col.offsetWidth };
  });
  expect({ font: big.font, width: big.width }).toEqual({ font: small.font, width: small.width });
  expect(small.transform).toMatch(/^matrix\(/);
});

test("US-052-AC3: for the same quran view and stage, each viewport shows the same verses and the same line breaks as the audience window", async ({ browser, tablet }) => {
  for (const view of [quranView(0), quranView(1)]) {
    const audience = await (await browser.newContext()).newPage();
    await openAudience(audience, STAGE_HD, view);
    const reference = await quranWords(audience);
    expect(reference.words.length).toBeGreaterThan(20);
    expect(reference.verseKeys.length).toBeGreaterThan(1);
    const refLines = lineIndexes(reference.words);
    expect(Math.max(...refLines)).toBeGreaterThan(3);
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await openTablet(page, tablet, vp, view, STAGE_HD);
      const got = await quranWords(page);
      const label = `page ${reference.current} at ${vp.width}x${vp.height}`;
      expect(got.current, label).toBe(reference.current);
      expect(got.verseKeys, label).toEqual(reference.verseKeys);
      expect(got.words.map((w) => w.text), label).toEqual(reference.words.map((w) => w.text));
      expect(lineIndexes(got.words), label).toEqual(refLines);
      for (let i = 0; i < got.words.length; i++) {
        expect(Math.abs(got.words[i].y - reference.words[i].y), `${label} word ${i}`).toBeLessThanOrEqual(2);
        expect(Math.abs(got.words[i].x - reference.words[i].x), `${label} word ${i}`).toBeLessThanOrEqual(2);
      }
      await ctx.close();
    }
    await audience.context().close();
  }
});

test("US-052-AC4: the picture is DOM text and the original image files: no canvas, video, svg image or screenshot", async ({ page, tablet }) => {
  // Text: the Arabic string is in the DOM as it was sent.
  await openTablet(page, tablet, VIEWPORTS[0], textView(), STAGE_HD);
  expect(await page.evaluate(() => document.querySelector('[data-audience-text-column] [lang="ar"]')!.textContent)).toBe(ARABIC_TEXT);
  expect(await page.evaluate(() => document.querySelectorAll("canvas, video, audio, iframe, object, embed, svg image, picture").length)).toBe(0);
  // Images: the file the server serves, byte for byte, drawn by an <img> of the page.
  for (const [view, original] of [[imageView(), png(7)], [pdfView(2), png(12)], [slidesView(1), png(2)]] as const) {
    await openTablet(page, tablet, VIEWPORTS[0], view, STAGE_HD);
    const { src, natural, canvases } = await page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>("[data-remote-stage] img.audience-media")!;
      return { src: img.getAttribute("src")!, natural: [img.naturalWidth, img.naturalHeight], canvases: document.querySelectorAll("canvas, video").length };
    });
    expect(src).toBe(`/asset/${assetId(original)}`);
    expect(natural).toEqual([640, 360]);
    expect(canvases).toBe(0);
    const served = await page.evaluate(async (s) => Array.from(new Uint8Array(await (await fetch(s)).arrayBuffer())), src);
    expect(Buffer.from(served).equals(Buffer.from(original.slice(original.indexOf(",") + 1), "base64"))).toBe(true);
  }
  // A Quran page and idle are DOM text and image files too.
  await openTablet(page, tablet, VIEWPORTS[0], quranView(0), STAGE_HD);
  expect(await page.evaluate(() => document.querySelectorAll("canvas, video").length)).toBe(0);
  expect(await page.evaluate(() => document.querySelector("[data-quran-page][data-current] [data-part='arabic']")!.textContent!.length)).toBeGreaterThan(5);
});

test("US-052-AC5: when stage is null the page uses the audience reference size, and still fits it to the screen", async ({ page, tablet }) => {
  await openTablet(page, tablet, { width: 1024, height: 600 }, textView(), null);
  const g = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-remote-stage]")!;
    const r = el.getBoundingClientRect();
    return { layout: [el.offsetWidth, el.offsetHeight], box: [r.width, r.height, r.left, r.top] };
  });
  expect(g.layout).toEqual([AUDIENCE_REFERENCE.width, AUDIENCE_REFERENCE.height]);
  const scale = Math.min(1024 / AUDIENCE_REFERENCE.width, 600 / AUDIENCE_REFERENCE.height);
  expect(g.box[0]).toBeCloseTo(AUDIENCE_REFERENCE.width * scale, 0);
  expect(g.box[1]).toBeCloseTo(AUDIENCE_REFERENCE.height * scale, 0);
  expect(g.box[2]).toBeCloseTo((1024 - AUDIENCE_REFERENCE.width * scale) / 2, 0);
  // A later event with a stage moves the same page to that size.
  await tablet.publish(textView(), STAGE_HD);
  await expect.poll(() => page.evaluate(() => (document.querySelector("[data-remote-stage]") as HTMLElement).offsetWidth)).toBe(1920);
});

test("US-052-AC6: rotating or resizing re-fits the picture within 500 ms, with no reload and no new stream connection", async ({ page, tablet }) => {
  const streams: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/stream") streams.push(r.url());
  });
  await openTablet(page, tablet, VIEWPORTS[0], textView(), STAGE_HD);
  await page.evaluate(() => ((window as unknown as { __same: number }).__same = 42));
  for (const vp of [VIEWPORTS[1], VIEWPORTS[3], VIEWPORTS[2], VIEWPORTS[0]]) {
    await page.setViewportSize(vp);
    const started = Date.now();
    const scale = Math.min(vp.width / 1920, vp.height / 1080);
    await expect
      .poll(() => page.evaluate(() => document.querySelector("[data-remote-stage]")!.getBoundingClientRect().width), { timeout: 500, intervals: [20] })
      .toBeCloseTo(1920 * scale, 0);
    expect(Date.now() - started).toBeLessThan(500);
  }
  expect(await page.evaluate(() => (window as unknown as { __same: number }).__same)).toBe(42);
  expect(streams).toHaveLength(1);
});

test("US-052-AC7: the page background is #000000 in every state, and before the first event and while view is null the whole screen is solid black", async ({ page, tablet, browser }) => {
  const backgrounds = () =>
    page.evaluate(() => ["html", "body", "#root", "[data-remote-screen]"].map((s) => getComputedStyle(document.querySelector(s)!).backgroundColor));
  const allBlack = async () => {
    const shot = decodePng(await page.screenshot());
    for (let y = 0; y < shot.height; y += 3) for (let x = 0; x < shot.width; x += 3) if (shot.pixel(x, y).some((c) => c !== 0)) return false;
    return true;
  };
  await page.setViewportSize({ width: 800, height: 600 });
  // Before the first event: the stream is held back for the first 1.5 s.
  const held = await (await browser.newContext()).newPage();
  await held.setViewportSize({ width: 800, height: 600 });
  await held.route("**/stream", () => {});
  await held.goto(tablet.origin + "/");
  await held.locator("[data-remote-screen]").waitFor();
  expect(await held.evaluate(() => ["html", "body", "#root", "[data-remote-screen]"].map((s) => getComputedStyle(document.querySelector(s)!).backgroundColor))).toEqual(Array(4).fill("rgb(0, 0, 0)"));
  expect(await held.evaluate(() => document.querySelector("[data-remote-stage]"))).toBeNull();
  const shot = decodePng(await held.screenshot());
  let lit = 0;
  for (let y = 0; y < shot.height; y += 3) for (let x = 0; x < shot.width; x += 3) if (shot.pixel(x, y).some((c) => c !== 0)) lit++;
  expect(lit).toBe(0);
  // View null.
  await tablet.publish(null, null);
  await page.goto(tablet.origin + "/");
  await page.locator("[data-remote-screen]").waitFor();
  await page.waitForTimeout(300);
  expect(await backgrounds()).toEqual(Array(4).fill("rgb(0, 0, 0)"));
  expect(await allBlack()).toBe(true);
  // Every state: idle (each screen), black, live.
  for (const [name, view] of Object.entries(ALL_VIEWS)) {
    await tablet.publish(view, STAGE_HD);
    await settled(page, view);
    expect(await backgrounds(), name).toEqual(Array(4).fill("rgb(0, 0, 0)"));
  }
  // And back to null: black again.
  await tablet.publish(null, null);
  await expect.poll(() => page.evaluate(() => document.querySelector("[data-remote-stage]"))).toBeNull();
  expect(await allBlack()).toBe(true);
});
