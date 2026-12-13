// Session 28: US-054-AC4 on the production bundle (Chromium and WebKit) against session 26's
// tablet server fixture: with no audience window the remote view's `stage` is null; the tablet page
// then pages the Quran at the audience reference size, and shows on every page the same verses as
// the page list made at that size by the shared paging function (`paginatePayload`, the one the
// host's Quran runtime uses: with no audience window it is given the reference size, proven on
// the shipped host shell by tests/unit/us-054-tablets-only.test.tsx). Here that list comes from
// the audience page at exactly the reference size.
import { test, expect } from "../harness/tablet";
import type { Page } from "@playwright/test";
import { AUDIENCE_REFERENCE } from "../../src/presenting/limits";
import { openAudience, quranView, settled } from "../harness/tablet-views";

/** Every Quran page the page has built, in order, as its verse keys; and which one is shown. */
function pageList(page: Page) {
  return page.evaluate(() => ({
    pages: Array.from(document.querySelectorAll("[data-quran-page]"), (p) => Array.from(p.querySelectorAll("[data-verse]"), (v) => `${v.getAttribute("data-verse")}#${v.getAttribute("data-piece") ?? ""}`)),
    current: document.querySelector("[data-quran-page][data-current]")?.getAttribute("data-quran-page") ?? null,
  }));
}

for (const viewport of [{ width: 1024, height: 600 }, { width: 800, height: 1280 }]) {
  test(`US-054-AC4: no audience window (stage null): the tablet page at ${viewport.width}x${viewport.height} shows the same verses per page as the page list at the reference size`, async ({ browser, tablet }) => {
    for (const [p, scale] of [[0, 120], [1, 120], [2, 160]] as const) {
      const view = quranView(p, scale);
      const host = await (await browser.newContext()).newPage();
      await openAudience(host, AUDIENCE_REFERENCE, view);
      const reference = await pageList(host);
      expect(reference.pages.length, "more than one page to compare").toBeGreaterThan(2);
      await host.context().close();

      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await tablet.publish(view, null);
      await page.setViewportSize(viewport);
      await page.goto(tablet.origin + "/");
      await settled(page, view);
      // The stage is laid out at the reference size.
      expect(await page.evaluate(() => [(document.querySelector("[data-remote-stage]") as HTMLElement).offsetWidth, (document.querySelector("[data-remote-stage]") as HTMLElement).offsetHeight])).toEqual([AUDIENCE_REFERENCE.width, AUDIENCE_REFERENCE.height]);
      const got = await pageList(page);
      expect(got.pages, `page list at scale ${scale}`).toEqual(reference.pages);
      expect(got.current).toBe(String(p));
      expect(got.current).toBe(reference.current);
      await ctx.close();
    }
  });
}
