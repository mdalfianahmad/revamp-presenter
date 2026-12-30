import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";

const tile = (page: Page, programme: string) => page.locator(`[data-view="home"] .logo-tile[data-programme="${programme}"]`);

async function openHome(page: Page) {
  await page.goto("/");
  await page.locator('[data-view="home"]').waitFor();
}

/** What the eye sees of a tile: its plate colour and size, and its focus ring. */
async function look(page: Page, programme: string) {
  const read = () =>
    tile(page, programme).evaluate((el) => {
      const button = getComputedStyle(el);
      const plate = getComputedStyle(el.querySelector(".logo-tile__plate")!);
      return {
        plateBackground: plate.backgroundColor,
        plateTransform: plate.transform,
        outlineStyle: button.outlineStyle,
        outlineWidth: button.outlineWidth,
      };
    });
  // Wait for CSS transitions to settle: two equal reads in a row.
  let previous = JSON.stringify(await read());
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(60);
    const now = JSON.stringify(await read());
    if (now === previous) return JSON.parse(now) as Awaited<ReturnType<typeof read>>;
    previous = now;
  }
  throw new Error("tile style never settled");
}

test("US-007-AC1: the three logo buttons show their real logo files", async ({ page, consoleErrors }) => {
  await openHome(page);
  const buttons = page.locator('[data-view="home"] button');
  await expect(buttons).toHaveCount(3);
  for (const programme of ["revamp", "relite", "btb"]) {
    const loaded = await tile(page, programme).locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
    expect(loaded, programme).toBe(true);
    const box = await tile(page, programme).locator(".logo-tile__plate").boundingBox();
    const imgBox = await tile(page, programme).locator("img").boundingBox();
    // The logo sits inside its tile with padding on every side (contained, not cropped).
    expect(imgBox!.x).toBeGreaterThan(box!.x);
    expect(imgBox!.y).toBeGreaterThan(box!.y);
    expect(imgBox!.x + imgBox!.width).toBeLessThan(box!.x + box!.width);
    expect(imgBox!.y + imgBox!.height).toBeLessThan(box!.y + box!.height);
  }
  expect(consoleErrors).toEqual([]);
});

test("US-007-AC2: the Tab key reaches Revamp, Relite and BTB in that order", async ({ page }) => {
  await openHome(page);
  const reached: string[] = [];
  for (let i = 0; i < 15 && reached.length < 3; i++) {
    await page.keyboard.press("Tab");
    const programme = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-programme") ?? null);
    if (programme) reached.push(programme);
  }
  expect(reached).toEqual(["revamp", "relite", "btb"]);
});

test("US-007-AC3: hover, pressed and keyboard focus each change the button's computed style, and differ from each other", async ({ page }) => {
  await openHome(page);
  await page.mouse.move(2, 2);
  const base = await look(page, "relite");

  await tile(page, "relite").hover();
  const hover = await look(page, "relite");

  await page.mouse.down();
  const pressed = await look(page, "relite");
  // Release away from the tile so the press does not count as a click.
  await page.mouse.move(2, 2);
  await page.mouse.up();

  // Keyboard focus: tab until the Relite tile has focus.
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    const programme = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-programme"));
    if (programme === "relite") break;
  }
  const focus = await look(page, "relite");

  const states = { base, hover, pressed, focus };
  for (const [name, state] of Object.entries(states)) {
    if (name !== "base") expect(state, `${name} differs from base`).not.toEqual(base);
  }
  expect(hover).not.toEqual(pressed);
  expect(hover).not.toEqual(focus);
  expect(pressed).not.toEqual(focus);
  expect(focus.outlineStyle).not.toBe("none");
  expect(base.outlineStyle === "none" || base.outlineWidth === "0px").toBe(true);
});

test("US-007-AC4: clicking a logo button opens that programme's hub", async ({ page }) => {
  await openHome(page);
  await tile(page, "btb").click();
  await expect(page.locator('[data-view="hub"][data-programme="btb"]')).toBeVisible();
});

test("US-008-AC3: each hub uses its programme colour (Revamp maroon, Relite teal, BTB green)", async ({ page }) => {
  const expected: Record<string, string> = {
    revamp: "rgb(122, 20, 22)",
    relite: "rgb(28, 53, 61)",
    btb: "rgb(55, 84, 60)",
  };
  for (const [programme, colour] of Object.entries(expected)) {
    await openHome(page);
    await tile(page, programme).click();
    const tiles = page.locator('[data-view="hub"] .hub-tile');
    const count = await tiles.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      expect(await tiles.nth(i).evaluate((el) => getComputedStyle(el).backgroundColor), `${programme} tile ${i}`).toBe(colour);
    }
  }
  // The CLASS submenu keeps the Revamp colour.
  await openHome(page);
  await tile(page, "revamp").click();
  await page.locator('.hub-tile[aria-label="CLASS"]').click();
  expect(await page.locator('[data-view="hub"] .hub-tile').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(expected.revamp);
});

test("US-010-AC3: as amended (4 and 30 December 2026), at 1280x800 Resources, Qasidah, Mawlid, PDFs sit directly below Sunnah, above Settings at the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  const order = ['[data-rail="logo"]', '[data-rail="home"]', '[data-rail="present"]', '[data-rail="black"]', '[data-rail="quran"]', '[data-rail="sunnah"]', '[data-rail-entry="resources"]', '[data-rail-entry="qasidah"]', '[data-rail-entry="mawlid"]', '[data-rail-entry="pdfs"]', '[data-rail="settings"]'];
  const boxes: { x: number; y: number; width: number; height: number }[] = [];
  for (const sel of order) {
    await expect(page.locator(sel), sel).toHaveCount(1);
    boxes.push((await page.locator(sel).boundingBox())!);
  }
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].y, order[i]).toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].height);
  // Directly below: nothing else in the rail between Sunnah and Resources, and so on down.
  const between = await page.locator("nav.rail").evaluate((rail) => {
    const items = Array.from(rail.querySelectorAll("[data-rail], [data-rail-entry]")).map((e) => e.getAttribute("data-rail") ?? `entry:${e.getAttribute("data-rail-entry")}`);
    return items.slice(items.indexOf("sunnah"), items.indexOf("sunnah") + 6);
  });
  expect(between).toEqual(["sunnah", "entry:resources", "entry:qasidah", "entry:mawlid", "entry:pdfs", "settings"]);
  await expect(page.locator('[data-rail-entry="resources"]')).toHaveText("Resources");
  await expect(page.locator('[data-rail-entry="qasidah"]')).toHaveText("Qasidah");
  await expect(page.locator('[data-rail-entry="mawlid"]')).toHaveText("Mawlid");
  await expect(page.locator('[data-rail-entry="pdfs"]')).toHaveText("PDFs");
  const settings = boxes[boxes.length - 1];
  expect(settings.y + settings.height).toBeGreaterThan(800 - 40);
});

test("US-010-AC3: at 1280x800 the rail is 92 px wide, top to bottom logo, Home, Present, Black, Quran, Sunnah, with Settings at the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  const rail = await page.locator("nav.rail").boundingBox();
  expect(rail!.width).toBe(92);
  const order = ["logo", "home", "present", "black", "quran", "sunnah", "settings"];
  const ys: number[] = [];
  for (const id of order) ys.push((await page.locator(`[data-rail="${id}"]`).boundingBox())!.y);
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  const settings = await page.locator('[data-rail="settings"]').boundingBox();
  expect(settings!.y + settings!.height).toBeGreaterThan(800 - 40);
  const quran = await page.locator('[data-rail="quran"]').boundingBox();
  const sunnah = await page.locator('[data-rail="sunnah"]').boundingBox();
  expect(settings!.y).toBeGreaterThan(sunnah!.y + sunnah!.height + 20); // a gap: Settings is at the bottom
  expect(quran!.y).toBeLessThan(sunnah!.y);
  const top = await page.locator("header.topbar").boundingBox();
  expect(top!.height).toBe(72);
});
