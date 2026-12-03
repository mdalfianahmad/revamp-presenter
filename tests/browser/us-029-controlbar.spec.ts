// Control bar on the production host bundle, seeded live through the in-memory bridge.
import { test, expect } from "../harness/fixtures";

const LIVE = {
  audience: "live",
  live: { kind: "quran", title: "Fixture Quran", payload: { verses: [{ surah: 1, ayah: 1, arabic: "بِسْمِ" }], textMode: "ar", scale: 100, page: 0, pageCount: 1 } },
  keyboard: "on",
  idleScreen: "revamp",
};

test("US-029-AC6: every bar control is a button with an accessible name and a target at least 44 px", async ({ page, consoleErrors }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript((s) => {
    (window as unknown as { __REVAMP_MEMORY_SEED__: unknown }).__REVAMP_MEMORY_SEED__ = s;
  }, LIVE);
  await page.goto("/");
  const bar = page.locator("[data-control-bar]");
  await expect(bar).toBeVisible();
  const buttons = bar.getByRole("button");
  await expect(buttons).toHaveCount(9);
  const names = ["Previous", "Next", "Scroll up", "Scroll down", "Zoom out", "Zoom in", "Black", "Stop", "Keyboard: on"];
  for (const name of names) {
    const b = bar.getByRole("button", { name, exact: true });
    await expect(b).toHaveCount(1);
    const box = (await b.boundingBox())!;
    expect(box.width, name).toBeGreaterThanOrEqual(44);
    expect(box.height, name).toBeGreaterThanOrEqual(44);
  }
  expect(consoleErrors).toEqual([]);
});
