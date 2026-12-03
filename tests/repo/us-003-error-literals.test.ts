import { describe, expect, test } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (full.endsWith(".ts") || full.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("US-003-AC1: error wording lives in one place", () => {
  test("US-003-AC1: no source file builds an error message with a code except the catalogue (src/log/errors.ts)", () => {
    const offenders = walk("src")
      .filter((f) => !f.endsWith("src/log/errors.ts"))
      .filter((f) => /Code [A-Z]+-[A-Z]+/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  test("US-003-AC1: the check sees a violation when one exists", () => {
    expect(/Code [A-Z]+-[A-Z]+/.test("Something failed. Code PAGE-FETCH-TIMEOUT.")).toBe(true);
    expect(/Code [A-Z]+-[A-Z]+/.test("Unsupported item.")).toBe(false);
  });
});
