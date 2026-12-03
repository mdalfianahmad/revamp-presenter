/**
 * Contract: `dompurify`, as used by the app's one sanitiser (`src/pages/sanitize.ts`), makes the
 * hostile fixture page safe in both engines, from a production build: inserted into a live
 * document, nothing in it runs, loads or navigates (US-014-AC1, AC2, AC3).
 */
import { test, expect } from "../harness/fixtures";
import { CONTRACT_ORIGIN } from "./origins";

test("US-014-AC2: dompurify output of the hostile fixture runs no script in a live document (sentinel stays unset)", async ({ page, blocked }) => {
  await page.goto(`${CONTRACT_ORIGIN}/sanitize.html`);
  await expect(page.locator("#status")).toHaveAttribute("data-status", "sanitised");
  // Give handlers (onerror, onload, autofocus) every chance to fire.
  await page.locator("#out").click({ position: { x: 2, y: 2 }, timeout: 2000 }).catch(() => undefined);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __revampSentinel?: unknown }).__revampSentinel)).toBeUndefined();
  const left = await page.locator("#out").evaluate((el) => ({
    forbidden: el.querySelectorAll("script, iframe, object, embed, svg, form, input, style, a").length,
    handlers: Array.from(el.querySelectorAll("*")).flatMap((e) => e.getAttributeNames().filter((n) => n.toLowerCase().startsWith("on"))),
    javascript: el.innerHTML.toLowerCase().includes("javascript:"),
    text: el.textContent,
  }));
  expect(left.forbidden).toBe(0);
  expect(left.handlers).toEqual([]);
  expect(left.javascript).toBe(false);
  expect(left.text).toContain("Safe text stays.");
  expect(left.text).toContain("Tap this link");
  expect(blocked).toEqual([]);
});

test("US-014-AC3: a link in the hostile fixture is plain text and clicking it navigates nowhere", async ({ page }) => {
  await page.goto(`${CONTRACT_ORIGIN}/sanitize.html`);
  await expect(page.locator("#status")).toHaveAttribute("data-status", "sanitised");
  const before = page.url();
  await page.getByText("Tap this link").click({ timeout: 5000 });
  await page.getByText("An outside link").click({ timeout: 5000 });
  await page.waitForTimeout(200);
  expect(page.url()).toBe(before);
  expect(await page.evaluate(() => (window as unknown as { __revampSentinel?: unknown }).__revampSentinel)).toBeUndefined();
});
