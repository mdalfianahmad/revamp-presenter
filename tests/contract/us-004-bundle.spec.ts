/**
 * Contract: the production bundle (dist/) of both pages renders in headless WebKit and
 * Chromium with all network requests blocked, without console errors.
 * Also the contract test for the runtime dependencies `react`, `react-dom` and
 * `@tauri-apps/api` (the bundle outside Tauri must fall back to the in-memory bridge).
 */
import { test, expect } from "../harness/fixtures";

for (const [name, path, root] of [
  ["host", "/", "main[data-route]"],
  ["audience", "/audience.html", "[data-audience-root]"],
] as const) {
  test(`US-004-AC2: ${name} page from the production bundle renders with network blocked and no console errors`, async ({ page, consoleErrors, blocked }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    // The production bundle: hashed assets from dist/, no Vite dev client.
    const scripts = await page.locator("script[src]").evaluateAll((els) => els.map((e) => e.getAttribute("src")));
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) expect(s).toMatch(/^\/assets\/[\w-]+-[\w-]{8}\.js$/);
    await expect(page.locator(root)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(consoleErrors).toEqual([]);
    expect(blocked).toEqual([]);
  });
}

test("US-004-AC6: @tauri-apps/api outside Tauri: the bundle selects the in-memory bridge and loads without Tauri globals", async ({ page, consoleErrors }) => {
  await page.goto("/audience.html");
  await expect(page.locator("[data-audience-root]")).toBeVisible();
  const probe = await page.evaluate(() => {
    const w = window as unknown as { __TAURI_INTERNALS__?: unknown; __REVAMP_MEMORY__?: { mutationCount(): number } };
    return { tauri: w.__TAURI_INTERNALS__ !== undefined, memory: typeof w.__REVAMP_MEMORY__?.mutationCount };
  });
  expect(probe).toEqual({ tauri: false, memory: "function" });
  expect(consoleErrors).toEqual([]);
});
