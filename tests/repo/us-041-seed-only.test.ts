import { describe, expect, test } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findSeedLiterals, seededStrings } from "../harness/seed-scan";

describe("US-041-AC8: resource labels and URLs live in the seed and nowhere else in src/", () => {
  test("US-041-AC8: no seeded URL or seeded label is written as a literal in src/ outside src/config/seed.ts", () => {
    const found = findSeedLiterals("src", ["config/seed.ts"]);
    expect(found).toEqual([]);
  });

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
});
