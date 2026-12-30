// US-039 on the production bundle in both engines (the in-memory bridge answers `captureWindow`
// with a fixture capture from `tests/fixtures/screenshot/`, scale 2, a 28 px title bar above the
// page). Real mouse drag, real overlay, real canvas cut; the PNG that reaches presenting state is
// decoded and its pixels checked (each fixture pixel encodes its own coordinates).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodePng } from "../harness/png";
import { test, expect } from "../harness/fixtures";

const DIR = join(import.meta.dirname, "../fixtures/screenshot");
const CAPTURES = JSON.parse(readFileSync(join(DIR, "captures.json"), "utf8")) as Record<string, { file: string; scale: number; image: object; outer: { x: number; y: number }; inner: { x: number; y: number } }>;
const code = (x: number, y: number): [number, number, number] => [x & 255, y & 255, ((x >> 8) << 4) | (y >> 8)];

type Snap = { audience?: string; live?: { kind: string; payload: { png: string } } } | null;

for (const scale of ["1.25", "2"]) {
  test.describe(`at scale ${scale}`, () => {
    const { file, ...geometry } = CAPTURES[scale];
    const top = geometry.inner.y - geometry.outer.y;

    test.beforeEach(async ({ page }) => {
      const base64 = readFileSync(join(DIR, file)).toString("base64");
      await page.addInitScript((capture) => {
        (window as unknown as { __REVAMP_MEMORY_CAPTURE__: unknown }).__REVAMP_MEMORY_CAPTURE__ = capture;
      }, { ...geometry, base64 });
      await page.goto("/");
      await page.locator('[data-rail="sunnah"]').click();
      await page.locator('[data-view="sunnah"] [data-send-to-screen] button').click();
      await expect(page.locator("[data-shot-overlay]")).toBeVisible();
    });

    test(`US-039-AC1: at scale ${scale} the frozen capture is shown full-window under the dimmed overlay with the hint`, async ({ page, consoleErrors }) => {
      await expect(page.locator("[data-shot-hint]")).toHaveText("Drag to select · Esc to cancel");
      const frozen = await page.locator("[data-shot-frozen]").evaluate((img: HTMLImageElement) => {
        const r = img.getBoundingClientRect();
        return { loaded: img.complete && img.naturalWidth > 0, natural: [img.naturalWidth, img.naturalHeight], top: r.top, left: r.left };
      });
      expect(frozen).toEqual({ loaded: true, natural: [(geometry.image as { width: number }).width, (geometry.image as { height: number }).height], top: -top / Number(scale), left: 0 });
      expect(consoleErrors).toEqual([]);
    });

    test(`US-039-AC3: at scale ${scale} Present sends a PNG of the selection size times the scale, cut where the drag was`, async ({ page, consoleErrors }) => {
      await page.mouse.move(30, 21);
      await page.mouse.down();
      await page.mouse.move(80, 50, { steps: 4 });
      await page.mouse.move(131, 78, { steps: 4 });
      await page.mouse.up();
      await expect(page.locator("[data-shot-actions] button")).toHaveText(["Present", "Copy", "Cancel"]);
      await page.locator('[data-shot-action="present"]').click();
      await expect(page.locator("[data-shot-overlay]")).toHaveCount(0);
      await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): Snap } }).__REVAMP_MEMORY__.snapshot()))?.live?.kind).toBe("image");
      const snap = await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { snapshot(): Snap } }).__REVAMP_MEMORY__.snapshot());
      const png = decodePng(Buffer.from(snap!.live!.payload.png.replace(/^data:image\/png;base64,/, ""), "base64"));
      const s = Number(scale);
      expect([png.width, png.height]).toEqual([Math.round(101 * s), Math.round(57 * s)]);
      const x0 = Math.round(30 * s);
      const y0 = top + Math.round(21 * s);
      expect(png.pixel(0, 0)).toEqual(code(x0, y0));
      expect(png.pixel(png.width - 1, png.height - 1)).toEqual(code(x0 + png.width - 1, y0 + png.height - 1));
      // US-039-AC6: only the crop is in presenting state.
      expect(JSON.stringify(snap)).not.toContain("blob:");
      expect(consoleErrors).toEqual([]);
    });

    test(`US-039-AC5: at scale ${scale} a drag smaller than 10x10 px is ignored and the hint stays`, async ({ page }) => {
      await page.mouse.move(40, 40);
      await page.mouse.down();
      await page.mouse.move(46, 90, { steps: 3 });
      await page.mouse.up();
      await expect(page.locator("[data-shot-actions]")).toHaveCount(0);
      await expect(page.locator("[data-shot-hint]")).toBeVisible();
    });

    test(`US-039-AC4: at scale ${scale} Esc discards the selection and sends nothing`, async ({ page }) => {
      const before = await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { mutationCount(): number } }).__REVAMP_MEMORY__.mutationCount());
      await page.mouse.move(30, 21);
      await page.mouse.down();
      await page.mouse.move(131, 78, { steps: 4 });
      await page.mouse.up();
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-shot-overlay]")).toHaveCount(0);
      const after = await page.evaluate(() => (window as unknown as { __REVAMP_MEMORY__: { mutationCount(): number } }).__REVAMP_MEMORY__.mutationCount());
      expect(after).toBe(before);
    });
  });
}
