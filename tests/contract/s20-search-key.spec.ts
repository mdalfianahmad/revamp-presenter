// Contract (US-004-AC6 rule), session 20: the qasidah search key (`src/qasidah/search.ts`) uses
// `String.prototype.normalize("NFD")`, the Unicode property escape `\p{M}` with the `u` flag and
// `toLowerCase` to fold Latin diacritics and Arabic tashkeel for matching only. Both engines must
// split and drop the marks the same way. S20_CONTRACT_BREAK=1 removes `normalize` from the page,
// to show this test can fail (recorded in NOTES.md, session 20).
import { test, expect } from "../harness/fixtures";

const NAME = "No PRD criterion: Alfian's request, 5 December 2026: qasidah search";

test(`${NAME}: NFD, \\p{M} and toLowerCase fold Latin diacritics and Arabic tashkeel the same way in both engines (contract)`, async ({ page, consoleErrors }) => {
  if (process.env.S20_CONTRACT_BREAK === "1") {
    await page.addInitScript(() => {
      (String.prototype as unknown as { normalize: (f?: string) => string }).normalize = function (this: string) {
        return String(this);
      };
    });
  }
  await page.goto("/audience.html");
  const r = await page.evaluate(() => {
    const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return {
      latin: fold("Ṣalātun ʿAlā al-Nabī"),
      arabic: fold("أَبْكِي عَلَى القُدْس"),
      superscriptAlef: fold("اللّٰه"),
      unchanged: "Ṣalātun",
    };
  });
  expect(r).toEqual({ latin: "salatun ʿala al-nabi", arabic: "ابكي على القدس", superscriptAlef: "الله", unchanged: "Ṣalātun" });
  expect(consoleErrors).toEqual([]);
});
