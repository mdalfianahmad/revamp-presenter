// US-035-AC4 on the production bundle (Chromium and WebKit): the audience page shows the same
// content in a 1280x720 window (the fallback) and in a 1920x1080 one (a projector), for every
// kind of live content, black and idle. Both window kinds load this one page (the real-runtime
// check of that is `src-tauri/tests/us_036_audience_window.rs`).
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { solidPngDataUrl } from "../harness/png";

const IMG = solidPngDataUrl(400, 300, [220, 20, 30]);
const STATES: Record<string, unknown> = {
  slides: { audience: "live", live: { kind: "slides", title: "S", payload: { images: [IMG, IMG], index: 1 } }, keyboard: "on", idleScreen: "relite" },
  pdf: { audience: "live", live: { kind: "pdf", title: "P", payload: { slot: "remind", pageCount: 2, page: 2, pages: [IMG, IMG] } }, keyboard: "on", idleScreen: "revamp" },
  text: { audience: "live", live: { kind: "text", title: "T", payload: { html: "<h2>Doa</h2><p>O Allah, benefit me.</p>", zoom: 160, scroll: 0 } }, keyboard: "on", idleScreen: "revamp" },
  black: { audience: "black", live: null, keyboard: "on", idleScreen: "revamp" },
  idle: { audience: "idle", live: null, keyboard: "on", idleScreen: "btb" },
};

/** What the page shows, without the pixel sizes that depend on the window. */
async function content(page: Page, size: { width: number; height: number }, seed: unknown) {
  await page.setViewportSize(size);
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, seed);
  await page.goto("/audience.html");
  await page.locator("[data-audience-screen]").waitFor();
  // Synchronisation only (orchestrator ruling E2): the page first renders the idle screen, then
  // the state the bridge answers with, so for a live or idle seed wait for that screen before
  // reading it. (Other seeds render the same idle screen either way.)
  const want = seed as { audience: string; live: { kind: string } | null; idleScreen: string };
  const seeded =
    want.audience === "live"
      ? `[data-audience-screen="live"][data-audience-kind="${want.live!.kind}"]`
      : want.audience === "idle"
        ? `[data-audience-screen="idle"] img[src*="/${want.idleScreen}"]`
        : null;
  if (seeded) await page.locator(seeded).waitFor({ state: "attached" });
  return page.evaluate(() => {
    const root = document.querySelector("[data-audience-root]")!.cloneNode(true) as Element;
    root.querySelectorAll("[style]").forEach((el) => el.removeAttribute("style"));
    return root.outerHTML;
  });
}

for (const [name, seed] of Object.entries(STATES)) {
  test(`US-035-AC4: ${name}: the 1280x720 window and the 1920x1080 window show the same content`, async ({ browser }) => {
    const small = await (await browser.newContext()).newPage();
    const big = await (await browser.newContext()).newPage();
    const a = await content(small, { width: 1280, height: 720 }, seed);
    const b = await content(big, { width: 1920, height: 1080 }, seed);
    expect(a.length).toBeGreaterThan(50);
    expect(a).toBe(b);
  });
}
