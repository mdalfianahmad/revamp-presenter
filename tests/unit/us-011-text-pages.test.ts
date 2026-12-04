// @vitest-environment jsdom
// Session 12: the render decision for revamp.sg pages without slide images, on pages captured
// from the live site (tests/fixtures/revamp/), JSON form and HTML page.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { chooseView } from "../../src/pages/decide";
import { extractHtml, extractJson, isEmptyPage } from "../../src/pages/extract";

const read = (p: string) => readFileSync(p, "utf8");
const SAYYIDUL_JSON = read("tests/fixtures/revamp/sayyidul-istighfar.format-json.json");
const SAYYIDUL_HTML = read("tests/fixtures/revamp/sayyidul-istighfar.html");
const DOA_JSON = read("tests/fixtures/revamp/doa-before-studying.format-json.json");

describe("S12 render decision", () => {
  test("US-011-AC4: the real text page has no content images, in its JSON form and its HTML page, and opens as text under auto", () => {
    for (const page of [extractJson(SAYYIDUL_JSON)!, extractHtml(SAYYIDUL_HTML)]) {
      expect(page.images).toEqual([]);
      expect(isEmptyPage(page)).toBe(false);
      expect(chooseView("auto", page)).toBe("text");
    }
    expect(extractJson(SAYYIDUL_JSON)!.title).toBe("Sayyidul Istighfar (Master of Forgiveness)");
  });

  test("US-011-AC4: render slides forces slides even on a page with no content images (the seed's mode decides, not the page)", () => {
    expect(chooseView("slides", extractJson(SAYYIDUL_JSON)!)).toBe("slides");
    expect(chooseView("slides", extractHtml(SAYYIDUL_HTML))).toBe("slides");
    expect(chooseView("text", extractJson(SAYYIDUL_JSON)!)).toBe("text");
  });

  test("US-011-AC4: render slides on the real slides page still opens as slides, and render text still forces text", () => {
    const doa = extractJson(DOA_JSON)!;
    expect(doa.images).toHaveLength(9);
    expect(chooseView("slides", doa)).toBe("slides");
    expect(chooseView("text", doa)).toBe("text");
    expect(chooseView("auto", doa)).toBe("slides");
  });
});
