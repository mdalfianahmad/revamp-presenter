/**
 * Contract: the bundled fonts load from the production bundle with network blocked, in both
 * engines, and nothing asks a font CDN. Contract test for the runtime dependencies
 * `@fontsource/scheherazade-new`, `@fontsource/dm-sans` and `@fontsource/cormorant-garamond`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test, expect, FONT_CDN_HOSTS } from "../harness/fixtures";
import { BUNDLED_FONTS, setTextAndReportFonts } from "./fonts";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

for (const path of ["/", "/audience.html"]) {
  test(`US-004-AC3: text in Scheherazade New, DM Sans and Cormorant Garamond reports those fonts loaded with network blocked (${path})`, async ({ page, blocked, consoleErrors }) => {
    await page.goto(path);
    const report = await setTextAndReportFonts(page);
    expect(report.map((r) => [r.family, r.loaded])).toEqual(BUNDLED_FONTS.map((f) => [f.family, true]));
    expect(blocked.filter((u) => FONT_CDN_HOSTS.some((h) => u.includes(h)))).toEqual([]);
    expect(blocked).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

test("US-004-AC3: the production bundle contains no request to a font CDN", () => {
  const files = walk("dist").filter((f) => /\.(html|js|css)$/.test(f));
  expect(files.length).toBeGreaterThan(0);
  const offenders = files.filter((f) => FONT_CDN_HOSTS.some((h) => readFileSync(f, "utf8").includes(h)));
  expect(offenders).toEqual([]);
  const fontFiles = walk("dist").filter((f) => /\.woff2?$/.test(f));
  expect(fontFiles.length).toBeGreaterThan(0);
});
