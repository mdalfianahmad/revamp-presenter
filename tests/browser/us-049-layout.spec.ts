// Host layout at real sizes (US-049) on the production host bundle and on the host fixture page
// (tests/contract/pages/host-fixture.html: the real shell, built with the app's Vite config,
// plus one fixture content view that offers the real "Send to screen" and the host text column).
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { CONTRACT_ORIGIN } from "../contract/origins";

const LONG = Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1}: the quick brown fox jumps over the lazy dog, again and again, so that every line wraps at the column edge.`).join(" ");
const LIVE = {
  audience: "live",
  live: { kind: "slides", title: "Fixture slides", payload: { images: ["data:image/png;base64,AA==", "data:image/png;base64,AB=="], index: 0 } },
  keyboard: "on",
  idleScreen: "revamp",
};
const RAIL = ["home", "present", "black", "quran", "sunnah", "settings"];
const ENTRIES = ["resources", "qasidah", "mawlid", "pdfs"];
const BAR = ["Previous", "Next", "Scroll up", "Scroll down", "Zoom out", "Zoom in", "Black", "Stop", "Keyboard: on"];

async function seed(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, LIVE);
}

/** Open the fixture page and its content view (REVAMP > CLASS > first page). */
async function openFixtureView(page: Page, width: number, height: number) {
  await seed(page, width, height);
  await page.goto(`${CONTRACT_ORIGIN}/host-fixture.html`);
  await page.locator("[data-control-bar]").waitFor();
  for (const name of ["REVAMP", "CLASS", "Doa after class"]) await page.getByRole("button", { name, exact: true }).first().click();
  await page.locator("[data-send-to-screen]").waitFor();
}

/**
 * After scrolling it into view inside its own container, the element is fully inside the
 * viewport and not cut by any ancestor that clips without a scrollbar.
 */
async function reachable(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = el.getBoundingClientRect();
    const inView = r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5;
    const clippedBy: string[] = [];
    for (let a = el.parentElement; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      const b = a.getBoundingClientRect();
      if (r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5) clippedBy.push(a.className || a.tagName);
    }
    return { inView, clippedBy };
  });
}

test("US-049-AC1: at 1024x600 every rail button, the nine bar controls and Send to screen are reachable and unclipped", async ({ page, consoleErrors }) => {
  await openFixtureView(page, 1024, 600);
  const targets = [
    ...RAIL.map((id) => `[data-rail="${id}"]`),
    ...ENTRIES.map((id) => `[data-rail-entry="${id}"]`),
    ...BAR.map((name) => `[data-control-bar] button[aria-label="${name}"], [data-control-bar] button:text-is("${name}")`),
    "[data-send-to-screen] button",
  ];
  for (const sel of targets) {
    const r = await reachable(page, sel);
    expect(r, sel).toEqual({ inView: true, clippedBy: [] });
  }
  // The page itself never scrolls sideways or down: each part scrolls in its own container.
  const doc = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));
  expect(doc).toEqual({ x: 0, y: 0 });
  expect(consoleErrors).toEqual([]);
});

test("US-049-AC1: at 1024x600 the rail stays inside the window and would scroll in its own container if it ever outgrew it", async ({ page }) => {
  await seed(page, 1024, 600);
  await page.goto("/");
  await page.locator("[data-control-bar]").waitFor();
  const rail = await page.locator("nav.rail").evaluate((el) => ({ overflow: getComputedStyle(el).overflowY, height: el.getBoundingClientRect().height }));
  expect(["auto", "scroll"]).toContain(rail.overflow);
  expect(rail.height).toBeLessThanOrEqual(600);
  for (const id of RAIL) expect(await reachable(page, `[data-rail="${id}"]`), id).toEqual({ inView: true, clippedBy: [] });
});

// Alfian, 30 December 2026: "i dont want to have to scroll the nav bar".
for (const [width, height] of [[1024, 600], [1280, 640], [1366, 700], [1366, 701], [1280, 800], [1920, 1080]] as const) {
  test(`US-049-AC1: at ${width}x${height} the whole rail shows without scrolling, every button at least 44 px high with its label inside`, async ({ page }) => {
    await seed(page, width, height);
    await page.goto("/");
    await page.locator("[data-control-bar]").waitFor();
    const rail = await page.locator("nav.rail").evaluate((el) => ({
      hidden: el.scrollHeight - el.clientHeight,
      sideways: el.scrollWidth - el.clientWidth,
      buttons: [...el.querySelectorAll<HTMLElement>("button")].map((b) => {
        const r = b.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(b);
        const t = text.getBoundingClientRect();
        return { label: b.textContent, height: r.height, fits: t.top >= r.top && t.bottom <= r.bottom && t.left >= r.left && t.right <= r.right, inWindow: r.top >= 0 && r.bottom <= window.innerHeight };
      }),
    }));
    expect(rail.hidden).toBe(0);
    expect(rail.sideways).toBe(0);
    expect(rail.buttons).toHaveLength(RAIL.length + ENTRIES.length);
    for (const b of rail.buttons) {
      expect(b.height, b.label!).toBeGreaterThanOrEqual(44);
      expect(b, b.label!).toMatchObject({ fits: true, inWindow: true });
    }
  });
}

test("US-049-AC2: at 1280x800 the rail is 92 px wide and the top bar 72 px high, as in the design artboard", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator(".topbar").waitFor();
  const rail = (await page.locator("nav.rail").boundingBox())!;
  const top = (await page.locator(".topbar").boundingBox())!;
  expect(rail.width).toBe(92);
  expect(rail.height).toBe(800);
  expect(top.height).toBe(72);
  expect(top.x).toBe(92);
  expect(top.width).toBe(1280 - 92);
  // While live the bar sits above the top bar; the proportions stay.
  await seed(page, 1280, 800);
  await page.goto("/");
  await page.locator("[data-control-bar]").waitFor();
  expect((await page.locator("nav.rail").boundingBox())!.width).toBe(92);
  expect((await page.locator(".topbar").boundingBox())!.height).toBe(72);
});

test("US-049-AC3: at 1920x1080 content areas grow and text lines stay at or under 780 px", async ({ page }) => {
  await openFixtureView(page, 1920, 1080);
  const outlet = (await page.locator(".outlet").boundingBox())!;
  expect(outlet.width).toBe(1920 - 92);
  await page.locator("[data-host-text-column]").evaluate((el, text) => {
    el.textContent = text;
  }, LONG);
  const lines = await page.locator("[data-host-text-column]").evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
    return { column: el.getBoundingClientRect().width, widest: Math.max(...rects.map((r) => r.width)), count: rects.length };
  });
  expect(lines.count).toBeGreaterThan(3);
  expect(lines.widest).toBeLessThanOrEqual(780);
  expect(lines.column).toBe(780);
  // At 1280x800 the same content area is smaller: it grew with the window.
  await page.setViewportSize({ width: 1280, height: 800 });
  expect((await page.locator(".outlet").boundingBox())!.width).toBe(1280 - 92);
});

// Alfian, 31 December 2026: the Quran controls sat against the rail. The PDF view had the same fault.
for (const [width, height, space] of [[1024, 600, 20], [1280, 800, 40], [1920, 1080, 40]] as const) {
  test(`US-049-AC5: at ${width}x${height} the Quran view keeps ${space} px and the PDF view 40 px from the rail and the edge, and the Quran controls are centred`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const inside = (root: string) =>
      page.locator(root).evaluate((el) => {
        const outer = el.getBoundingClientRect();
        const kids = Array.from(el.querySelectorAll("button, input, h1, p, li")).map((k) => k.getBoundingClientRect()).filter((r) => r.width > 0);
        return { left: Math.min(...kids.map((r) => r.left)) - outer.left, right: outer.right - Math.max(...kids.map((r) => r.right)) };
      });
    await page.locator('[data-rail="quran"]').click();
    await page.locator("[data-verse-list] li").first().waitFor();
    const quran = await inside(".quran-view");
    expect(quran.left).toBeGreaterThanOrEqual(space);
    expect(quran.right).toBeGreaterThanOrEqual(space);
    for (const row of [".quran-view__inputs", ".quran-view__title"]) {
      const off = await page.locator(row).evaluate((el) => {
        const view = el.closest(".quran-view")!.getBoundingClientRect();
        // One line of the row: its first and last items at the same height.
        const kids = Array.from(el.children).map((k) => k.getBoundingClientRect());
        const line = kids.filter((r) => r.top < kids[0].bottom);
        return Math.abs(Math.min(...line.map((r) => r.left)) + Math.max(...line.map((r) => r.right)) - (view.left + view.right)) / 2;
      });
      expect(off, row).toBeLessThanOrEqual(2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('[data-rail="home"]').click();
    await page.getByRole("button", { name: "REVAMP", exact: true }).click();
    await page.getByRole("button", { name: "REMIND", exact: true }).click();
    await page.locator(".pdf-view__settings").waitFor();
    const pdf = await inside(".pdf-view");
    expect(pdf.left).toBeGreaterThanOrEqual(40);
    expect(pdf.right).toBeGreaterThanOrEqual(40);
  });
}
