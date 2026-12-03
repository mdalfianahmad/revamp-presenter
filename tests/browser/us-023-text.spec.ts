// US-023-AC3 on the production host bundle (Chromium and WebKit): in the Quran view the Arabic
// is laid out right-to-left in the bundled Scheherazade New, the English left-to-right.
import { test, expect } from "../harness/fixtures";

test("US-023-AC3: Arabic renders right-to-left in Scheherazade New from the bundle; English renders left-to-right", async ({ page, blocked, consoleErrors }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator('[data-rail="quran"]').click();
  await page.locator('[data-view="quran"][data-quran-state="ready"]').waitFor({ timeout: 30_000 });
  const r = await page.evaluate(async () => {
    const ar = document.querySelector<HTMLElement>('[data-verse-list] [data-verse="1:2"] [data-part="arabic"]')!;
    const en = document.querySelector<HTMLElement>('[data-verse-list] [data-verse="1:2"] [data-part="translation"]')!;
    const a = getComputedStyle(ar);
    const e = getComputedStyle(en);
    await document.fonts.ready;
    // The first family in the Arabic stack is the bundled face, and it is loaded for this text.
    const first = a.fontFamily.split(",")[0].replace(/["']/g, "").trim();
    const faces = Array.from(document.fonts).filter((f) => f.family.replace(/["']/g, "") === first);
    return {
      arDir: a.direction,
      arFamily: first,
      loaded: document.fonts.check(`${a.fontSize} ${a.fontFamily}`, ar.textContent ?? ""),
      faceLoaded: faces.some((f) => f.status === "loaded"),
      enDir: e.direction,
    };
  });
  expect(r.arDir).toBe("rtl");
  expect(r.arFamily).toBe("Scheherazade New");
  expect(r.loaded).toBe(true);
  expect(r.faceLoaded).toBe(true);
  expect(r.enDir).toBe("ltr");
  expect(blocked).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
