// Status, preview and live text scrolling on the production host bundle (Chromium and WebKit).
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";

const LONG_TEXT = Array.from({ length: 60 }, (_, i) => `<p>Line ${i + 1} of the fixture text, long enough to wrap and scroll.</p>`).join("");
const seed = (live: unknown, audience = "live") => ({ audience, live, keyboard: "on", idleScreen: "relite" });
const TEXT = { kind: "text", title: "Fixture text", payload: { html: LONG_TEXT, zoom: 160, scroll: 0 } };

async function open(page: Page, s: unknown) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript((v) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = v;
  }, s);
  await page.goto("/");
  await page.locator("[data-preview]").waitFor();
  // Ruling E2 (session 14): every seed here is live or black. Since the live preview panel, the
  // idle top-bar preview drawn before the host restores the seeded state is replaced by the
  // panel's one, so wait for the live state (the control bar) before measuring the preview.
  await page.locator("[data-control-bar]").waitFor();
}
const snapshot = (page: Page) =>
  page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): { audience: string; live: { payload: { scroll: number } } } } }).__REVAMP_MEMORY__.snapshot());

test("US-032-AC1: the status dot is red (#E0524A) only while live; grey while idle and black", async ({ page, consoleErrors }) => {
  await open(page, seed(TEXT));
  const dot = page.locator("[data-status-dot]");
  await expect(page.locator("[data-status]")).toHaveText("Live");
  expect(await dot.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(224, 82, 74)");
  await page.locator("[data-control-bar] [data-black-control]").click();
  await expect(page.locator("[data-status]")).toHaveText("Audience: black");
  expect(await dot.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(138, 125, 115)");
  await page.locator("[data-control-bar]").getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator("[data-status]")).toHaveText("Display ready");
  expect(await dot.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(138, 125, 115)");
  expect(consoleErrors).toEqual([]);
});

test("US-032-AC2: the preview is 16:9 and follows a state change within 500 ms", async ({ page }) => {
  await open(page, seed({ kind: "pdf", title: "P", payload: { slot: "remind", pageCount: 2, page: 1, pages: ["data:image/png;base64,AA==", "data:image/png;base64,AB=="] } }));
  const box = (await page.locator("[data-preview]").boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
  const ms = await page.evaluate(async () => {
    const next = Array.from(document.querySelectorAll("[data-control-bar] button")).find((b) => b.getAttribute("aria-label") === "Next") as HTMLButtonElement;
    const t0 = performance.now();
    next.click();
    for (;;) {
      const src = document.querySelector("[data-preview] [data-audience-screen] img")?.getAttribute("src");
      if (src === "data:image/png;base64,AB==") return performance.now() - t0;
      if (performance.now() - t0 > 2000) return Infinity;
      await new Promise((r) => requestAnimationFrame(r));
    }
  });
  expect(ms).toBeLessThan(500);
});

test("US-032-AC3: the preview shows the idle logo plate when idle and solid black when black", async ({ page }) => {
  await open(page, seed(TEXT, "black"));
  await expect(page.locator("[data-preview] [data-audience-screen]")).toHaveAttribute("data-audience-screen", "black");
  await expect(page.locator("[data-preview] [data-audience-screen] *")).toHaveCount(0);
  await page.locator("[data-control-bar]").getByRole("button", { name: "Stop", exact: true }).click();
  const plate = page.locator("[data-preview] [data-audience-plate]");
  await expect(plate).toHaveCount(1);
  expect(await plate.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(251, 248, 243)");
  expect(await plate.locator("img").getAttribute("src")).toMatch(/revamp[^/]*\.png$/); // the host config idle screen (default), not the seeded value
});

test("US-029-AC4: Scroll down moves live text by 25 percent of the audience viewport height, measured on the real layout", async ({ page }) => {
  await open(page, seed(TEXT));
  await page.evaluate(() => document.fonts.ready);
  await page.locator("[data-control-bar]").getByRole("button", { name: "Scroll down" }).click();
  const after = await snapshot(page);
  const m = await page.locator("[data-preview] [data-audience-text-scroller]").evaluate((el) => {
    const col = el.querySelector("[data-audience-text-column]") as HTMLElement;
    return { viewport: el.clientHeight, content: col.offsetHeight };
  });
  expect(m.viewport).toBe(720);
  expect(m.content).toBeGreaterThan(720 * 2);
  expect(after.live.payload.scroll * (m.content - m.viewport)).toBeCloseTo(0.25 * 720, 3);
});
