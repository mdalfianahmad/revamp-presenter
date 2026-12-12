// @vitest-environment jsdom
// Session 26: the sanitised-HTML fixture the tablet stream tests carry (US-051-AC5) is exactly
// what the app's sanitiser makes of a real page, so "character for character" is proven on the
// HTML a text slide really holds, not on a hand-written stand-in.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { extractJson } from "../../src/pages/extract";
import { sanitizePageHtml } from "../../src/pages/sanitize";

describe("US-051 sanitised fixture", () => {
  test("US-051-AC5: the sanitised fixture equals the sanitiser's output for the saved page", () => {
    const page = extractJson(readFileSync("tests/fixtures/revamp/sayyidul-istighfar.format-json.json", "utf8"));
    expect(page).not.toBeNull();
    const fixture = readFileSync("tests/fixtures/remote/sanitised-sayyidul-istighfar.html", "utf8");
    expect(sanitizePageHtml(page!.html, page!.images)).toBe(fixture);
    // It holds what makes the comparison worth doing: Arabic with marks, and markup.
    expect(fixture).toMatch(/[ً-ْ]/);
    expect(fixture).toContain("<");
  });
});
