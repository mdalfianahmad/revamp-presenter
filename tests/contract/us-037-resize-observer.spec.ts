// Contract (US-004-AC6 rule): `ResizeObserver` reports a box's new size in both engines. The
// Sunnah view uses it to keep the native surface over its area when the layout changes
// (`src/sunnah/SunnahView.tsx`, US-037-AC1).
import { test, expect } from "../harness/fixtures";

test("US-037-AC1: ResizeObserver reports an element's new size (contract)", async ({ page, consoleErrors }) => {
  await page.goto("/");
  const sizes = await page.evaluate(async () => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;left:0;top:0;width:200px;height:100px";
    document.body.appendChild(box);
    const seen: Array<[number, number]> = [];
    await new Promise<void>((resolve) => {
      const observer = new ResizeObserver((entries) => {
        const r = entries[0].target.getBoundingClientRect();
        seen.push([r.width, r.height]);
        if (seen.length === 1) setTimeout(() => (box.style.width = "320px"), 0);
        else {
          observer.disconnect();
          resolve();
        }
      });
      observer.observe(box);
    });
    return seen;
  });
  expect(sizes).toEqual([[200, 100], [320, 100]]);
  expect(consoleErrors).toEqual([]);
});
