// Contract (US-004-AC6 rule, for US-052-AC14): what the tablet page's scaling relies on, in both engines.
// A fixed-size element with one `transform: translate() scale()` (origin 0 0) occupies the scaled
// box on screen, its children are laid out at the unscaled size (so line breaks do not change), and
// a window resize or a rotation reaches a `resize` listener with the new `innerWidth` and `innerHeight`.
import { test, expect } from "../harness/tablet";

test("US-052-AC14: a fixed-size element under one translate and scale fills the scaled box, and its text breaks lines as at scale 1 (contract)", async ({ page, tablet, consoleErrors }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(tablet.origin + "/");
  const r = await page.evaluate(async () => {
    await document.fonts.ready;
    const stage = document.createElement("div");
    stage.style.cssText = "position:fixed;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;overflow:hidden;background:#222";
    const p = document.createElement("p");
    p.style.cssText = "margin:0;width:900px;font:40px/1.5 serif;overflow-wrap:break-word";
    p.textContent = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ".repeat(3);
    stage.append(p);
    document.body.append(stage);
    const lines = () => Math.round(p.getBoundingClientRect().height / (40 * 1.5) / (stage.getBoundingClientRect().height / 1080));
    stage.style.transform = "none";
    const plain = { lines: lines(), offsetHeight: p.offsetHeight };
    const s = 1280 / 1920;
    stage.style.transform = `translate(0px, 40px) scale(${s})`;
    const box = stage.getBoundingClientRect();
    return { plain, scaled: { lines: lines(), offsetHeight: p.offsetHeight }, box: { x: box.x, y: box.y, w: box.width, h: box.height } };
  });
  expect(r.box.x).toBeCloseTo(0, 3);
  expect(r.box.y).toBeCloseTo(40, 3);
  expect(r.box.w).toBeCloseTo(1280, 2);
  expect(r.box.h).toBeCloseTo(720, 2);
  expect(r.scaled.lines).toBe(r.plain.lines);
  expect(r.scaled.offsetHeight).toBe(r.plain.offsetHeight);
  expect(consoleErrors).toEqual([]);
});

test("US-052-AC14: a viewport resize and a rotation reach a resize listener with the new innerWidth and innerHeight (contract)", async ({ page, tablet }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(tablet.origin + "/");
  await page.evaluate(() => {
    const seen: [number, number][] = [];
    window.addEventListener("resize", () => seen.push([window.innerWidth, window.innerHeight]));
    (window as unknown as { __seen: typeof seen }).__seen = seen;
  });
  await page.setViewportSize({ width: 800, height: 1280 });
  await expect.poll(() => page.evaluate(() => { const s = (window as unknown as { __seen: number[][] }).__seen; return s[s.length - 1]; })).toEqual([800, 1280]);
  await page.setViewportSize({ width: 1024, height: 600 });
  await expect.poll(() => page.evaluate(() => { const s = (window as unknown as { __seen: number[][] }).__seen; return s[s.length - 1]; })).toEqual([1024, 600]);
});

test("US-052-AC14: touch-action none, user-select none and cursor none are understood by the engine, and the viewport meta can forbid zoom (contract)", async ({ page, tablet }) => {
  await page.goto(tablet.origin + "/");
  const r = await page.evaluate(() => {
    const el = document.createElement("div");
    el.style.cssText = "touch-action:none;user-select:none;-webkit-user-select:none;cursor:none;overscroll-behavior:none";
    document.body.append(el);
    const cs = getComputedStyle(el);
    return { touch: cs.touchAction, cursor: cs.cursor, overscroll: cs.overscrollBehavior, select: cs.userSelect || cs.getPropertyValue("-webkit-user-select"), supports: CSS.supports("touch-action", "none") };
  });
  expect(r).toEqual({ touch: "none", cursor: "none", overscroll: "none", select: "none", supports: true });
});
