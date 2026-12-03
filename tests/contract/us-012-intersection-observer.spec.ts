/**
 * Contract: `IntersectionObserver` with a scrolling element as its root reports an element as
 * intersecting only once it is scrolled into that element's view, in both engines (used by the
 * slide viewer's lazy thumbnails, US-012-AC6, US-017-AC4).
 */
import { test, expect } from "../harness/fixtures";

test("US-012-AC6: IntersectionObserver reports a thumbnail only once it is scrolled into its strip", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const strip = document.createElement("div");
    strip.style.cssText = "width:200px;height:50px;overflow-x:auto;display:flex;position:fixed;top:0;left:0";
    const items = Array.from({ length: 50 }, () => {
      const b = document.createElement("div");
      b.style.cssText = "flex:0 0 80px;height:45px";
      strip.appendChild(b);
      return b;
    });
    document.body.appendChild(strip);
    const seen = new Set<number>();
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && seen.add(items.indexOf(e.target as HTMLDivElement))), { root: strip });
    items.forEach((i) => io.observe(i));
    const frame = () => new Promise((r) => setTimeout(r, 150));
    await frame();
    const before = [...seen].sort((a, b) => a - b);
    strip.scrollLeft = strip.scrollWidth;
    await frame();
    return { before, after: [...seen].sort((a, b) => a - b) };
  });
  expect(result.before).toEqual([0, 1, 2]);
  expect(result.after).toContain(49);
  expect(result.after).not.toContain(25);
});
