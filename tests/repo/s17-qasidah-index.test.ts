// Session 17, Alfian's request of 4 December 2026 (no PRD criterion): the Qasidah list is data
// generated once from the bundled PDF (`scripts/gen_qasidah_index.py`, pypdf) and committed as
// `src/qasidah/qasidah-index.json`. This test opens the PDF itself with pdf.js (the engine the app
// already ships) and checks the committed list against the PDF's own index pages: the same number
// of qasidahs, in the same order, each starting at the page its index-page link points to.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import index from "../../src/qasidah/qasidah-index.json";
import { QASIDAH_PDF } from "../../src/qasidah/source";

const ROOT = join(__dirname, "../..");
const PDF_PATH = join(ROOT, QASIDAH_PDF.path);
const NAME = "No PRD criterion: Alfian's request, 4 December 2026 — Qasidah";

type Doc = Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;
let doc: Doc;
let bytes: Uint8Array;

/** Every internal link on an index page, in reading order (top row first, left to right), as 1-based target pages. */
async function indexLinks(pageNumber: number): Promise<number[]> {
  const page = await doc.getPage(pageNumber);
  const annotations = (await page.getAnnotations()) as Array<{ subtype: string; rect: number[]; dest?: unknown }>;
  const links = annotations.filter((a) => a.subtype === "Link" && Array.isArray(a.dest));
  links.sort((a, b) => b.rect[3] - a.rect[3] || a.rect[0] - b.rect[0]);
  const out: number[] = [];
  for (const link of links) {
    const ref = (link.dest as unknown[])[0] as { num: number; gen: number };
    out.push((await doc.getPageIndex(ref)) + 1);
  }
  return out;
}

beforeAll(async () => {
  bytes = new Uint8Array(readFileSync(PDF_PATH));
  doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, verbosity: 0 }).promise;
}, 60_000);

describe(`${NAME} index generated from the bundled PDF`, () => {
  test(`${NAME}: the bundled PDF is the one the list was made from (sha256, size, page count) and assets/qasidah/SHA256SUMS holds its hash`, () => {
    const sha = createHash("sha256").update(bytes).digest("hex");
    expect(sha).toBe(index.pdf.sha256);
    expect(bytes.length).toBe(index.pdf.bytes);
    expect(doc.numPages).toBe(index.pdf.pages);
    const sums = readFileSync(join(ROOT, "assets/qasidah/SHA256SUMS"), "utf8");
    expect(sums).toBe(`${sha}  ${QASIDAH_PDF.path.split("/").pop()}\n`);
    expect(index.pdf.file).toBe(QASIDAH_PDF.path);
  });

  test(`${NAME}: the list has one entry per qasidah link on the index pages, in index order, each starting at that link's target page`, async () => {
    const targets: number[] = [];
    for (const p of index.indexPages) targets.push(...(await indexLinks(p)));
    // The two corner links of every index page go back to the front matter, not to a qasidah.
    const lastIndexPage = Math.max(...index.indexPages);
    const qasidahLinks = targets.filter((t) => t > lastIndexPage);
    expect(targets.length - qasidahLinks.length).toBe(2 * index.indexPages.length);
    // Alfian, 4 December 2026: the outline additions named in the script follow the linked qasidahs.
    const linked = index.entries.filter((e) => !("addedFrom" in e));
    expect(linked.length).toBe(qasidahLinks.length);
    expect(linked.map((e) => e.startPage)).toEqual(qasidahLinks);
    expect(index.entries.slice(0, linked.length)).toEqual(linked);
  }, 60_000);

  test(`${NAME}: Alfian's decision of 4 December 2026: "Prayer for Palestine", which no index page links, is added last, at its outline section's first and last page in the PDF`, async () => {
    expect(index.outlineAdditions).toEqual(["Prayer for Palestine"]);
    const outline = (await doc.getOutline()) as Array<{ title: string; dest: unknown }>;
    const starts: { title: string; start: number }[] = [];
    for (const item of outline) {
      const dest = typeof item.dest === "string" ? await doc.getDestination(item.dest) : (item.dest as unknown[]);
      const ref = dest![0] as { num: number; gen: number };
      starts.push({ title: item.title, start: (await doc.getPageIndex(ref)) + 1 });
    }
    starts.sort((a, b) => a.start - b.start);
    const added = index.entries.filter((e) => "addedFrom" in e);
    expect(index.entries.slice(-added.length)).toEqual(added);
    expect(added.map((e) => e.transliteration)).toEqual(index.outlineAdditions);
    for (const e of added) {
      expect((e as { addedFrom?: string }).addedFrom).toBe("outline");
      const i = starts.findIndex((s) => s.title === e.transliteration);
      expect(i, e.transliteration).toBeGreaterThanOrEqual(0);
      expect(e.startPage).toBe(starts[i].start);
      expect(e.endPage).toBe(i + 1 < starts.length ? starts[i + 1].start - 1 : doc.numPages);
      // No index page links it (otherwise it would be in the linked list).
      expect(index.entries.filter((x) => x.startPage === e.startPage)).toHaveLength(1);
    }
  }, 60_000);

  test(`${NAME}: the index pages are the PDF's "Qasidahs" pages`, async () => {
    for (const p of index.indexPages) {
      const text = await doc.getPage(p).then((page) => page.getTextContent());
      const joined = text.items.map((i) => ("str" in i ? i.str : "")).join("");
      expect(joined, `page ${p}`).toMatch(/Qasidahs\s*\(/);
    }
  });

  test(`${NAME}: every entry has a transliteration, a page range inside the PDF and a unique id; each start page is inside the PDF`, () => {
    const ids = new Set<string>();
    for (const e of index.entries) {
      expect(e.transliteration.length, e.id).toBeGreaterThan(0);
      expect(e.startPage).toBeGreaterThanOrEqual(1);
      expect(e.endPage).toBeGreaterThanOrEqual(e.startPage);
      expect(e.endPage).toBeLessThanOrEqual(index.pdf.pages);
      expect(e.arabic === null || typeof e.arabic === "string").toBe(true);
      ids.add(e.id);
    }
    expect(ids.size).toBe(index.entries.length);
  });

  test(`${NAME}: the outline sections cover every page once, in order, and each entry is one of them`, () => {
    const s = index.sections;
    expect(s[0].startPage).toBe(1);
    expect(s[s.length - 1].endPage).toBe(index.pdf.pages);
    for (let i = 1; i < s.length; i++) expect(s[i].startPage).toBe(s[i - 1].endPage + 1);
    for (const e of index.entries) expect(s).toContainEqual({ title: e.transliteration, startPage: e.startPage, endPage: e.endPage });
  });
});
