/**
 * S33-lag (owner report, 24 December 2026): flipping quickly through a long PDF on slow Wi-Fi. The
 * real tablet page and server, with every page image held back: downloads of pages already flipped
 * past are stopped, so the page shown does not wait behind them.
 */
import { test, expect } from "../harness/tablet";
import { solidPngDataUrl } from "../harness/png";

test("S33: images of pages flipped past are let go, and the page shown at the end loads", async ({ page, tablet, browserName }) => {
  const pages = Array.from({ length: 12 }, (_, i) => solidPngDataUrl(64, 36, [i * 20, 10, 10]));
  const pdf = (n: number) => ({ audience: "live", live: { kind: "pdf", title: "P", payload: { slot: "remind", pageCount: 12, page: n, pages } }, keyboard: "on", idleScreen: "none" });
  const asked = new Set<string>();
  const stopped = new Set<string>();
  page.on("requestfailed", (r) => stopped.add(new URL(r.url()).pathname));
  let open = () => {};
  const gate = new Promise<void>((r) => (open = r));
  await page.route("**/asset/*", async (route) => {
    asked.add(new URL(route.request().url()).pathname);
    await gate;
    await route.continue().catch(() => undefined);
  });
  await page.goto(tablet.origin + "/");
  for (let n = 1; n <= 12; n++) {
    await tablet.publish(pdf(n), { width: 1280, height: 720 });
    await page.waitForTimeout(100);
  }
  // Only the last page and the one before it are still wanted. Chromium only: the tablets run Chrome
  // (PRD 8.5), and WebKit reports no stopped request while requests are held back by the test.
  if (browserName === "chromium") await expect.poll(() => asked.size - stopped.size).toBeLessThanOrEqual(2);
  open();
  await expect.poll(() => page.locator("img.audience-media").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(64);
});
