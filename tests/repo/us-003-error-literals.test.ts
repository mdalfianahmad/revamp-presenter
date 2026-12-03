import { describe, expect, test } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ERROR_SENTENCES, isErrorCode } from "../../src/log/errors";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (full.endsWith(".ts") || full.endsWith(".tsx")) out.push(full);
  }
  return out;
}

/** Every string literal shaped like an error code ("AREA-WHAT") in src/, outside the catalogue. */
function codesUsed(files: string[]): { file: string; code: string }[] {
  const out: { file: string; code: string }[] = [];
  const call = /"([A-Z]+-[A-Z0-9]+(?:-[A-Z0-9]+)*)"/g;
  for (const file of files) {
    for (const m of readFileSync(file, "utf8").matchAll(call)) out.push({ file, code: m[1] });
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

  test("US-003-AC1: every code the source shows or logs is in the catalogue, with a sentence", () => {
    const used = codesUsed(walk("src").filter((f) => !f.endsWith("src/log/errors.ts")));
    // The app does show errors (config, navigation): the scan is not looking at nothing.
    const seen = new Set(used.map((u) => u.code));
    for (const code of ["CONFIG-CORRUPT", "CONFIG-NEWER", "NAV-TYPE"]) expect(seen.has(code), code).toBe(true);
    for (const { file, code } of used) {
      expect(isErrorCode(code), `${file}: ${code}`).toBe(true);
      expect(ERROR_SENTENCES[code as keyof typeof ERROR_SENTENCES], `${file}: ${code}`).toMatch(/^[A-Za-z].*\.$/);
    }
  });

  test("US-003-AC1: the check sees a violation when one exists", () => {
    expect(/Code [A-Z]+-[A-Z]+/.test("Something failed. Code PAGE-FETCH-TIMEOUT.")).toBe(true);
    expect(/Code [A-Z]+-[A-Z]+/.test("Unsupported item.")).toBe(false);
  });
});
