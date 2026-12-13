// Session 28: the Tablet displays card on the production bundle (Chromium and WebKit): reachable by
// scrolling at a 1024x600 host window, never on the audience display or a tablet (US-053-AC7), and
// its addresses are text a person can select (US-053-AC2).
import { test, expect } from "../harness/tablet";
import type { Page } from "@playwright/test";
import { textView, settled } from "../harness/tablet-views";

async function openCard(page: Page) {
  await page.goto("/");
  await page.locator('[data-view="home"]').waitFor();
  await page.locator('[data-rail="settings"]').click();
  await expect(page.locator('[data-card="tablets"]')).toBeAttached();
}

/** Scroll `el` into view and check it is inside the window and not covered. */
async function reachable(page: Page, selector: string) {
  const el = page.locator(selector);
  await el.scrollIntoViewIfNeeded();
  return el.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const inViewport = box.top >= 0 && box.left >= 0 && box.bottom <= window.innerHeight && box.right <= window.innerWidth && box.width > 0 && box.height > 0;
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return inViewport && hit !== null && (hit === node || node.contains(hit) || hit.contains(node));
  });
}

test("US-053-AC7: at a 1024x600 host window the Tablet displays card and every control in it, on and off, is reachable by scrolling", async ({ page, consoleErrors }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await openCard(page);
  const card = '[data-card="tablets"]';
  // Below the first screenful: it is reached by scrolling the Settings area.
  const top = await page.locator(card).evaluate((n) => n.getBoundingClientRect().top);
  expect(top).toBeGreaterThan(600);
  for (const f of ["remote-enabled", "remote-port", "remote-name"]) expect(await reachable(page, `${card} [data-field="${f}"]`), f).toBe(true);
  await page.locator(`${card} [data-field="remote-enabled"]`).check();
  await expect(page.locator(`${card} [data-address]`).first()).toBeVisible();
  const rows = await page.locator(`${card} [data-address]`).count();
  expect(rows).toBeGreaterThan(0);
  for (let i = 0; i < rows; i++) expect(await reachable(page, `${card} [data-address] >> nth=${i}`), `address ${i}`).toBe(true);
  expect(await reachable(page, `${card} [data-remote-clients]`)).toBe(true);
  // The whole card fits the window's width (nothing cut off sideways).
  const box = await page.locator(card).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(1024);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test("US-053-AC2: a listed address is text a person can select and copy, exactly as shown", async ({ page }) => {
  await openCard(page);
  await page.locator('[data-card="tablets"] [data-field="remote-enabled"]').check();
  const url = page.locator('[data-card="tablets"] [data-address-url]').nth(1);
  await expect(url).toHaveText("http://192.168.1.10:8317/");
  // Select it the way a person does: a triple click on the text.
  await url.click({ clickCount: 3 });
  const selected = await page.evaluate(() => window.getSelection()!.toString().trim());
  expect(selected).toBe("http://192.168.1.10:8317/");
  expect(await url.evaluate((n) => getComputedStyle(n).userSelect || getComputedStyle(n).webkitUserSelect)).not.toBe("none");
});

test("US-053-AC7: the card is never on the audience display: with tablet displays on in the host, the audience page and what it is given hold nothing of it", async ({ page, browser }) => {
  await openCard(page);
  await page.locator('[data-card="tablets"] [data-field="remote-enabled"]').check();
  await expect(page.locator('[data-card="tablets"] [data-address]').first()).toBeVisible();
  const published = JSON.stringify(await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): unknown } }).__REVAMP_MEMORY__.snapshot()));
  for (const s of ["Tablet displays", "8317", ".local", "192.168.1.10", "tablets connected"]) expect(published.includes(s), s).toBe(false);
  const audience = await (await browser.newContext()).newPage();
  await audience.goto("/audience.html");
  await audience.locator("[data-audience-root]").waitFor();
  expect(await audience.locator('[data-card], [data-qr], [data-settings-card]').count()).toBe(0);
  expect(await audience.evaluate(() => document.body.innerText.includes("Tablet displays"))).toBe(false);
  await audience.context().close();
});

test("US-053-AC7: the card is never on a tablet: the tablet page from the tablet server shows the view and nothing of Settings", async ({ page, tablet }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tablet.publish(textView(), { width: 1280, height: 720 });
  await page.goto(tablet.origin + "/");
  await settled(page, textView());
  expect(await page.locator('[data-card], [data-qr], [data-settings-card], [data-view="settings"]').count()).toBe(0);
  expect(await page.evaluate(() => document.body.innerText.includes("Tablet displays"))).toBe(false);
});
