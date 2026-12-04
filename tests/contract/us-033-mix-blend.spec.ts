/**
 * Contract (US-004-AC6 rule), session 13: CSS `mix-blend-mode: multiply` on an <img> inside a
 * cream plate, through the app's one shared class (`LOGO_BLEND_CLASS`, `src/nav/logo-blend.ts`,
 * styled in `src/nav/logo-blend.css`). Used so the solid white background of `btb.png` and
 * `revamp.png` disappears into the cream plate (Alfian's request, 4 December 2026; no PRD
 * criterion names it, the surfaces are US-007-AC1, US-010-AC3, US-032-AC3, US-033-AC4).
 * Runs on the audience page of the production bundle (it ships the class), in both engines.
 *
 * The check can fail: the same image without the class keeps its white.
 */
import { test, expect } from "../harness/fixtures";
import type { Page } from "@playwright/test";
import { decodePng } from "../harness/png";
import { LOGO_BLEND_CLASS } from "../../src/nav/logo-blend";

const CREAM = [251, 248, 243];
const BLUE = [30, 140, 220];

/** A 200x200 white picture with a 100x100 blue square in the middle, on a cream plate. */
async function place(page: Page, className: string) {
  await page.goto("/audience.html");
  await page.evaluate(async (cls) => {
    const c = document.createElement("canvas");
    c.width = c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "rgb(255,255,255)";
    g.fillRect(0, 0, 200, 200);
    g.fillStyle = "rgb(30,140,220)";
    g.fillRect(50, 50, 100, 100);
    const plate = document.createElement("div");
    plate.style.cssText = "position:fixed;left:0;top:0;width:300px;height:300px;padding:50px;box-sizing:border-box;background:#fbf8f3;z-index:10";
    const img = document.createElement("img");
    img.className = cls;
    img.style.cssText = "display:block;width:200px;height:200px";
    await new Promise((r) => {
      img.onload = r;
      img.src = c.toDataURL("image/png");
    });
    plate.appendChild(img);
    document.body.appendChild(plate);
  }, className);
  const png = decodePng(await page.screenshot());
  const k = png.width / page.viewportSize()!.width;
  return (x: number, y: number) => png.pixel(Math.floor(x * k), Math.floor(y * k));
}

const close = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

test("US-033-AC4: mix-blend-mode multiply through the shared logo class: white becomes the plate colour, colour kept (contract)", async ({ page, consoleErrors }) => {
  const px = await place(page, LOGO_BLEND_CLASS);
  expect(px(20, 20)).toEqual(CREAM); // the plate itself
  for (const [x, y] of [[60, 60], [240, 60], [60, 240], [240, 240]]) expect(close(px(x, y), CREAM, 2), `white corner ${px(x, y)}`).toBe(true);
  // Blue multiplied by cream: 30x251/255, 140x248/255, 220x243/255.
  expect(close(px(150, 150), [30, 136, 210], 3), `blue ${px(150, 150)}`).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test("US-033-AC4: mix-blend-mode contract can fail: without the class the white stays white", async ({ page }) => {
  const px = await place(page, "");
  expect(close(px(60, 60), [255, 255, 255], 1)).toBe(true);
  expect(close(px(150, 150), BLUE, 3)).toBe(true);
});
