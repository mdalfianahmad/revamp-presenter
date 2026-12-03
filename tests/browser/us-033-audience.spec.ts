// Audience page rendering on the production bundle (Chromium and WebKit), seeded through the
// in-memory bridge (the bundle outside Tauri). Viewport 1280x720 (design/Audience.dc.html).
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { decodePng, solidPngDataUrl } from "../harness/png";

const W = 1280;
const H = 720;
const RED: [number, number, number] = [220, 20, 30];
const IMG_4x3 = solidPngDataUrl(400, 300, RED);
const IMG_TALL = solidPngDataUrl(100, 400, RED);

type Seed = Record<string, unknown>;
const live = (live: Seed, audience = "live", idleScreen = "revamp"): Seed => ({ audience, live, keyboard: "on", idleScreen });
const idle = (idleScreen: string): Seed => ({ audience: "idle", live: null, keyboard: "on", idleScreen });

const LONG_TEXT = Array.from({ length: 40 }, (_, i) => `<p>Line ${i + 1} of the fixture text, long enough to wrap and scroll.</p>`).join("");
const KINDS: Record<string, Seed> = {
  slides: { kind: "slides", title: "S", payload: { images: [IMG_TALL, IMG_4x3], index: 1 } },
  pdf: { kind: "pdf", title: "P", payload: { slot: "remind", pageCount: 2, page: 2, pages: [IMG_TALL, IMG_4x3] } },
  image: { kind: "image", title: "I", payload: { png: IMG_4x3 } },
  text: { kind: "text", title: "T", payload: { html: LONG_TEXT, zoom: 160, scroll: 0.5 } },
  quran: { kind: "quran", title: "Q", payload: { verses: [{ surah: 1, ayah: 1, arabic: "بِسْمِ" }], textMode: "ar", scale: 100, page: 0, pageCount: 1 } },
};

async function openWith(page: Page, seed: Seed | null) {
  await page.setViewportSize({ width: W, height: H });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, seed);
  await page.goto("/audience.html");
  await page.locator("[data-audience-screen]").waitFor();
}

/** Screenshot pixels addressed in CSS pixels (WebKit's Desktop Safari profile has a device scale of 2). */
async function shot(page: Page) {
  const png = decodePng(await page.screenshot());
  const k = png.width / page.viewportSize()!.width;
  return { pixel: (x: number, y: number) => png.pixel(Math.floor(x * k), Math.floor(y * k)) };
}
const isRed = (p: number[]) => p[0] > 180 && p[1] < 70 && p[2] < 80;
const isBlack = (p: number[]) => p[0] < 8 && p[1] < 8 && p[2] < 8;

for (const kind of ["slides", "pdf", "image"]) {
  test(`US-033-AC1: ${kind} shows one image centred on black, as large as fits, aspect ratio kept`, async ({ page, consoleErrors }) => {
    await openWith(page, live(KINDS[kind]));
    await expect(page.locator("[data-audience-screen] img")).toHaveCount(1);
    await page.waitForFunction(() => (document.querySelector("[data-audience-screen] img") as HTMLImageElement)?.complete);
    const s = await shot(page);
    // 400x300 (4:3) in 1280x720: 960x720, from x = 160 to 1120, full height.
    expect(isBlack(s.pixel(150, 360))).toBe(true);
    expect(isRed(s.pixel(170, 360))).toBe(true);
    expect(isRed(s.pixel(1110, 360))).toBe(true);
    expect(isBlack(s.pixel(1130, 360))).toBe(true);
    expect(isRed(s.pixel(640, 2))).toBe(true);
    expect(isRed(s.pixel(640, 717))).toBe(true);
    // Nothing else on screen: no text anywhere.
    expect(await page.locator("[data-audience-root]").innerText()).toBe("");
    expect(consoleErrors).toEqual([]);
  });
}

test("US-033-AC1: a tall image fills the height and is centred with black either side", async ({ page }) => {
  await openWith(page, live({ ...KINDS.slides, payload: { images: [IMG_TALL], index: 0 } }));
  await page.waitForFunction(() => (document.querySelector("[data-audience-screen] img") as HTMLImageElement)?.complete);
  const s = await shot(page);
  // 100x400 (1:4) in 1280x720: 180x720, from x = 550 to 730.
  expect(isBlack(s.pixel(540, 360))).toBe(true);
  expect(isRed(s.pixel(560, 360))).toBe(true);
  expect(isRed(s.pixel(720, 360))).toBe(true);
  expect(isBlack(s.pixel(740, 360))).toBe(true);
});

test("US-033-AC2: text is a centred column on black; base size is the audience height / 45 x zoom", async ({ page }) => {
  await openWith(page, live(KINDS.text));
  const m = await page.locator("[data-audience-text-column]").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: window.innerWidth - r.right, font: parseFloat(getComputedStyle(el).fontSize) };
  });
  expect(m.font).toBeCloseTo((H / 45) * 1.6, 1);
  expect(Math.abs(m.left - m.right)).toBeLessThan(1);
  expect(m.left).toBeGreaterThan(0);
});

test("US-033-AC2: the live scroll fraction positions the text inside the audience viewport", async ({ page }) => {
  await openWith(page, live(KINDS.text));
  await page.evaluate(() => document.fonts.ready);
  const s = await page.locator("[data-audience-text-scroller]").evaluate((el) => {
    const col = el.querySelector("[data-audience-text-column]")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return { offset: box.top - col.top, range: col.height - box.height };
  });
  expect(s.range).toBeGreaterThan(H);
  expect(Math.abs(s.offset - 0.5 * s.range)).toBeLessThanOrEqual(1);
});

for (const logo of ["revamp", "relite", "btb"]) {
  test(`US-033-AC4: idle screen ${logo} shows its logo file centred on a cream plate (#FBF8F3) on black`, async ({ page, consoleErrors }) => {
    await openWith(page, idle(logo));
    const plate = page.locator("[data-audience-plate]");
    await expect(plate).toBeVisible();
    const m = await plate.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const img = el.querySelector("img") as HTMLImageElement;
      return {
        bg: getComputedStyle(el).backgroundColor,
        cx: r.left + r.width / 2, cy: r.top + r.height / 2,
        src: img.getAttribute("src"), loaded: img.complete && img.naturalWidth > 0,
      };
    });
    expect(m.bg).toBe("rgb(251, 248, 243)");
    expect(m.src).toMatch(new RegExp(`/${logo}[^/]*\\.png$`));
    expect(m.loaded).toBe(true);
    expect(Math.abs(m.cx - W / 2)).toBeLessThan(1);
    expect(Math.abs(m.cy - H / 2)).toBeLessThan(1);
    const s = await shot(page);
    expect(isBlack(s.pixel(5, 5))).toBe(true);
    expect(consoleErrors).toEqual([]);
  });
}

test("US-033-AC4: idle screen none is solid black", async ({ page }) => {
  await openWith(page, idle("none"));
  await expect(page.locator("[data-audience-screen] *")).toHaveCount(0);
  const s = await shot(page);
  for (const [x, y] of [[5, 5], [640, 360], [1275, 715], [320, 180]]) expect(isBlack(s.pixel(x, y))).toBe(true);
});

const ALL_STATES: [string, Seed | null][] = [
  ["no state", null],
  ["idle revamp", idle("revamp")],
  ["idle none", idle("none")],
  ...Object.entries(KINDS).flatMap(([k, c]): [string, Seed][] => [[`live ${k}`, live(c)], [`black ${k}`, live(c, "black")]]),
];

test("US-033-AC5: no cursor, scrollbar, focus ring or tooltip in any state", async ({ page }) => {
  for (const [, seed] of ALL_STATES) {
    await openWith(page, seed);
    await page.mouse.move(640, 360);
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const els = [document.documentElement, document.body, ...document.querySelectorAll("body *")] as HTMLElement[];
      const root = document.scrollingElement!;
      return {
        cursors: [...new Set(els.map((e) => getComputedStyle(e).cursor))],
        outlines: els.filter((e) => getComputedStyle(e).outlineStyle !== "none").length,
        titles: document.querySelectorAll("[title]").length,
        focusable: document.querySelectorAll("a[href], button, input, select, textarea, [tabindex], [contenteditable]").length,
        active: document.activeElement === document.body || document.activeElement === null,
        scrollX: root.scrollWidth > root.clientWidth,
        scrollY: root.scrollHeight > root.clientHeight,
        scrollers: els.filter((e) => ["auto", "scroll"].includes(getComputedStyle(e).overflowY) || ["auto", "scroll"].includes(getComputedStyle(e).overflowX)).length,
      };
    });
    expect(r).toEqual({ cursors: ["none"], outlines: 0, titles: 0, focusable: 0, active: true, scrollX: false, scrollY: false, scrollers: 0 });
  }
});

test("US-033-AC6: the background is #000000 in every state", async ({ page }) => {
  for (const [name, seed] of ALL_STATES) {
    await openWith(page, seed);
    const bgs = await page.evaluate(() =>
      [document.documentElement, document.body, document.getElementById("root"), document.querySelector("[data-audience-root]"), document.querySelector("[data-audience-screen]")]
        .map((e) => getComputedStyle(e as Element).backgroundColor),
    );
    for (const bg of bgs) expect(bg, name).toMatch(/^rgba?\(0, 0, 0(, 1)?\)$|^rgba\(0, 0, 0, 0\)$/);
    expect(bgs[1], name).toBe("rgb(0, 0, 0)");
    expect(bgs[4], name).toBe("rgb(0, 0, 0)");
    const s = await shot(page);
    expect(isBlack(s.pixel(2, 2)), name).toBe(true);
    expect(isBlack(s.pixel(1277, 717)), name).toBe(true);
  }
});

test("US-001-AC4: the audience page reloaded while live shows the live content without a new Send", async ({ page }) => {
  await openWith(page, live(KINDS.image));
  await expect(page.locator('[data-audience-screen="live"][data-audience-kind="image"] img')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('[data-audience-screen="live"][data-audience-kind="image"] img')).toHaveCount(1);
  await expect(page.locator("[data-audience-plate]")).toHaveCount(0);
});
