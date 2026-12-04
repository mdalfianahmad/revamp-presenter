import { describe, expect, test } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findSeedLiterals, seededStrings } from "../harness/seed-scan";

describe("US-041-AC8: resource labels and URLs live in the seed and nowhere else in src/", () => {
  // Timeout budget only (ruling E2): the scan parses each script once per seeded label (24 x 142 files),
  // 1.5 s alone and up to about 3 s under the full suite here, over the 5 s default on a CI runner.
  test("US-041-AC8: no seeded URL or seeded label is written as a literal in src/ outside src/config/seed.ts", () => {
    const found = findSeedLiterals("src", ["config/seed.ts"]);
    expect(found).toEqual([]);
  }, 30_000);

  test("US-041-AC8: the scan knows the seeded strings (it is not scanning for nothing)", () => {
    const { urls, labels } = seededStrings();
    expect(urls.length).toBeGreaterThan(10);
    expect(urls.every((u) => u.startsWith("https://"))).toBe(true);
    expect(labels).toEqual(expect.arrayContaining(["READ", "NOR", "Doa before class", "PRE-CLASS ZIKIR"]));
  });

  test("US-041-AC8: the scan fails when a component hard-codes a seeded URL or label", () => {
    const dir = mkdtempSync(join(tmpdir(), "seedscan-"));
    mkdirSync(join(dir, "nav"));
    const { urls } = seededStrings();
    writeFileSync(join(dir, "nav", "Bad.tsx"), `export const a = "${urls[0]}";\nexport const b = 'READ';\n`);
    const found = findSeedLiterals(dir, []);
    expect(found.map((f) => f.kind).sort()).toEqual(["label", "url"]);
    // The seed file itself is allowed to hold them.
    mkdirSync(join(dir, "config"));
    writeFileSync(join(dir, "config", "seed.ts"), `export const a = "${urls[0]}";\n`);
    expect(findSeedLiterals(dir, ["config/seed.ts"])).toHaveLength(2);
  });

  /** A temporary src/ tree holding one screen file with `body`; returns the scan's findings. */
  function scanScreen(body: string, name = "Screen.tsx") {
    const dir = mkdtempSync(join(tmpdir(), "seedscan-"));
    mkdirSync(join(dir, "nav"));
    writeFileSync(join(dir, "nav", name), body);
    return findSeedLiterals(dir, []);
  }
  const labelsFound = (body: string, name?: string) =>
    scanScreen(body, name).filter((f) => f.kind === "label").map((f) => f.literal);

  test("US-041-AC8: the scan fails when a screen writes a seeded label as JSX text, with no quotes", () => {
    expect(labelsFound("export const A = () => <span>PRE-CLASS ZIKIR</span>;\n")).toEqual(["PRE-CLASS ZIKIR"]);
    expect(labelsFound("export const A = () => (\n  <h2>\n    Doa before class\n  </h2>\n);\n")).toEqual(["Doa before class"]);
    expect(labelsFound("export const A = () => <li>Open READ now</li>;\n")).toEqual(["READ"]);
    expect(labelsFound("export const A = (n: number) => <p>{n} Surah Yasin</p>;\n")).toEqual(["Surah Yasin"]);
    expect(labelsFound("export const A = () => <button aria-label=\"Go to NOR\" />;\n")).toEqual(["NOR"]);
  });

  test("US-041-AC8: the scan fails when a screen writes a seeded label inside a template literal", () => {
    expect(labelsFound("export const t = `PRE-CLASS ZIKIR`;\n")).toEqual(["PRE-CLASS ZIKIR"]);
    expect(labelsFound("export const t = (n: number) => `${n}. Doa after class`;\n")).toEqual(["Doa after class"]);
    expect(labelsFound("export const t = (n: number) => `Week ${n}: RELITE ${n}`;\n")).toEqual(["RELITE"]);
  });

  test("US-041-AC8: the scan fails on a seeded label in a string that holds more than the label", () => {
    expect(labelsFound('export const s = "Open REMIND";\n')).toEqual(["REMIND"]);
  });

  test("US-041-AC8: the scan does not flag a label that is only part of a longer word or code", () => {
    // READ inside READY, READ-ONLY and CONFIG-READ; REVAMP inside REVAMP.SG; NOR inside NORTH.
    const body = [
      'export const a = "READY";',
      "export const B = () => <p>READ-ONLY copy. Code CONFIG-READ.</p>;",
      "export const c = `REVAMP.SG`;",
      "export const D = () => <span>NORTH</span>;",
      "export const e = 'read';",
      "",
    ].join("\n");
    expect(labelsFound(body)).toEqual([]);
  });

  test("US-041-AC8: comments and identifiers are not screens: a label there is not flagged", () => {
    const body = ["// READ hub tiles come from config, not from PRE-CLASS ZIKIR literals", "/* Surah Yasin */", "export const READ = 1;", ""].join("\n");
    expect(labelsFound(body)).toEqual([]);
  });

  test("US-041-AC8: the seed file may hold every label, in any form (tests/fixtures is outside src/ and not scanned)", () => {
    const dir = mkdtempSync(join(tmpdir(), "seedscan-"));
    mkdirSync(join(dir, "config"));
    writeFileSync(join(dir, "config", "seed.ts"), "export const a = `PRE-CLASS ZIKIR`;\nexport const B = () => <b>READ</b>;\n");
    expect(findSeedLiterals(dir, ["config/seed.ts"])).toEqual([]);
  });
});
