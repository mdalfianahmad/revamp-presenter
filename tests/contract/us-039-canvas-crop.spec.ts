// Contract (US-004-AC6 rule) and US-039-AC3 on real engines: `createImageBitmap` of a PNG blob,
// canvas `drawImage` of a source rectangle, `toBlob` and `toDataURL` as PNG, and
// `URL.createObjectURL` for the frozen image, through the app's own `src/screenshot/image.ts` and
// crop math. The fixture captures (`tests/fixtures/screenshot/`) encode each pixel's coordinates
// (R = x mod 256, G = y mod 256, B = (x div 256) * 16 + y div 256), so the cut is checked by
// reading its corner pixels back.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONTRACT_ORIGIN } from "./origins";
import { decodePng } from "../harness/png";
import { test, expect } from "../harness/fixtures";

const DIR = join(import.meta.dirname, "../fixtures/screenshot");
type Capture = { file: string; scale: number; image: { width: number; height: number }; outer: { x: number; y: number }; inner: { x: number; y: number; width: number; height: number } };
const CAPTURES = JSON.parse(readFileSync(join(DIR, "captures.json"), "utf8")) as Record<string, Capture>;
const SELECTION = { x: 30, y: 21, width: 101, height: 57 };

const code = (x: number, y: number): [number, number, number] => [x & 255, y & 255, ((x >> 8) << 4) | (y >> 8)];

for (const [scale, capture] of Object.entries(CAPTURES)) {
  test(`US-039-AC3: at scale ${scale} the cut PNG is the selection size times the scale, cut at the selected place (contract)`, async ({ page, consoleErrors }) => {
    await page.goto(`${CONTRACT_ORIGIN}/screenshot.html`);
    await expect(page.locator("#status")).toHaveAttribute("data-status", "ready");
    const { file, ...geometry } = capture;
    const b64 = readFileSync(join(DIR, file)).toString("base64");
    const r = await page.evaluate(
      async ({ b64, geometry, sel }) => {
        type Api = {
          cropRect(s: typeof sel, g: typeof geometry): { x: number; y: number; width: number; height: number };
          cropPng(png: Uint8Array, r: unknown): Promise<{ dataUrl: string; bytes: Uint8Array; width: number; height: number }>;
          frozenUrl(png: Uint8Array): Promise<string>;
          releaseUrl(url: string): void;
        };
        const api = (window as unknown as { __shot: Api }).__shot;
        const png = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        // The frozen image shows from its object URL at the capture's size.
        const url = await api.frozenUrl(png);
        const img = new Image();
        img.src = url;
        await img.decode();
        const frozen = [img.naturalWidth, img.naturalHeight];
        api.releaseUrl(url);
        const rect = api.cropRect(sel, { ...geometry, png } as never);
        const out = await api.cropPng(png, rect);
        let bin = "";
        for (const b of out.bytes) bin += String.fromCharCode(b);
        return { rect, frozen, dataUrl: out.dataUrl, bytes: btoa(bin), size: [out.width, out.height] };
      },
      { b64, geometry, sel: SELECTION },
    );
    const s = Number(scale);
    const top = capture.inner.y - capture.outer.y;
    expect(r.frozen).toEqual([capture.image.width, capture.image.height]);
    expect(r.rect).toEqual({ x: Math.round(SELECTION.x * s), y: top + Math.round(SELECTION.y * s), width: Math.round(SELECTION.width * s), height: Math.round(SELECTION.height * s) });
    for (const encoded of [Buffer.from(r.bytes, "base64"), Buffer.from(r.dataUrl.replace(/^data:image\/png;base64,/, ""), "base64")]) {
      const png = decodePng(encoded);
      expect([png.width, png.height]).toEqual([Math.round(SELECTION.width * s), Math.round(SELECTION.height * s)]);
      expect(png.pixel(0, 0)).toEqual(code(r.rect.x, r.rect.y));
      expect(png.pixel(png.width - 1, png.height - 1)).toEqual(code(r.rect.x + r.rect.width - 1, r.rect.y + r.rect.height - 1));
      expect(png.pixel(png.width - 1, 0)).toEqual(code(r.rect.x + r.rect.width - 1, r.rect.y));
    }
    expect(r.size).toEqual([Math.round(SELECTION.width * s), Math.round(SELECTION.height * s)]);
    expect(consoleErrors).toEqual([]);
  });
}
