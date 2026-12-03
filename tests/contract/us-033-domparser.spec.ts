// Contract (US-004-AC6 rule): `DOMParser` parses the text payload into an inert document in both
// engines: elements, attributes and exact text come through; scripts and handlers do not run.
// Used by `src/audience/render/SafeHtml.tsx` (US-033-AC2).
import { test, expect } from "../harness/fixtures";

const ARABIC = "بِسْمِ ٱللَّهِ  ٱلرَّحْمَٰنِ ";

test("US-033-AC2: DOMParser gives an inert document with exact text (contract)", async ({ page, consoleErrors }) => {
  await page.goto("/audience.html");
  const r = await page.evaluate(async (arabic) => {
    const w = window as unknown as { __ran?: number };
    const doc = new DOMParser().parseFromString(
      `<p dir="rtl" lang="ar">${arabic}</p><script>window.__ran = 1</script><img src="x" onerror="window.__ran = 2">`,
      "text/html",
    );
    await new Promise((r) => setTimeout(r, 100));
    const p = doc.body.querySelector("p")!;
    return { text: p.firstChild!.nodeValue, dir: p.getAttribute("dir"), lang: p.getAttribute("lang"), tags: Array.from(doc.body.children, (e) => e.localName), ran: w.__ran ?? null };
  }, ARABIC);
  expect(r).toEqual({ text: ARABIC, dir: "rtl", lang: "ar", tags: ["p", "script", "img"], ran: null });
  expect(consoleErrors).toEqual([]);
});
