import { describe, expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { cargoDependencies, tableAfterHeading, uncontractedDependencies, type DependencyRow } from "../harness/targets";

const read = (p: string) => readFileSync(p, "utf8");
const readIfExists = (p: string) => (existsSync(p) ? read(p) : undefined);

function prdTargets() {
  const t = tableAfterHeading(read("PRD.md"), "8.5 Target environments");
  if (!t) throw new Error("PRD 8.5 table not found");
  return t;
}

function dependencyRows(): DependencyRow[] {
  const t = tableAfterHeading(read("docs/TARGETS.md"), "Runtime dependencies");
  if (!t) throw new Error("docs/TARGETS.md has no 'Runtime dependencies' table");
  const col = (n: string) => t.header.indexOf(n);
  return t.rows.map((r) => ({
    name: r[col("Dependency")].replace(/`/g, ""),
    manifest: r[col("Manifest")].replace(/`/g, ""),
    contractTest: r[col("Contract test")],
  }));
}

function declaredDependencies() {
  const pkg = JSON.parse(read("package.json")) as { dependencies?: Record<string, string> };
  return [
    ...Object.keys(pkg.dependencies ?? {}).map((name) => ({ name, manifest: "package.json" })),
    ...cargoDependencies(read("src-tauri/Cargo.toml")).map((name) => ({ name, manifest: "src-tauri/Cargo.toml" })),
    ...cargoDependencies(read("src-tauri/core/Cargo.toml")).map((name) => ({ name, manifest: "src-tauri/core/Cargo.toml" })),
  ];
}

describe("docs/TARGETS.md", () => {
  test("US-004-AC1: the baseline lists each target with its minimum and stand-in engine, matching PRD 8.5", () => {
    const prd = prdTargets();
    const doc = tableAfterHeading(read("docs/TARGETS.md"), "Baseline");
    expect(doc, "docs/TARGETS.md needs a 'Baseline' table").toBeDefined();
    expect(doc!.header).toEqual(prd.header);
    const byTarget = (t: typeof prd) => Object.fromEntries(t.rows.map((r) => [r[0], r]));
    expect(byTarget(doc!)).toEqual(byTarget(prd));
    const standIn = prd.header.findIndex((h) => h.startsWith("Stand-in"));
    expect(Object.fromEntries(doc!.rows.map((r) => [r[0], r[standIn]]))).toEqual({
      Windows: "Playwright Chromium",
      macOS: "Playwright WebKit",
      Linux: "n/a",
    });
  });

  test("US-004-AC6: every runtime dependency in package.json and Cargo.toml is listed with an existing contract test that names it", () => {
    expect(uncontractedDependencies(declaredDependencies(), dependencyRows(), readIfExists)).toEqual([]);
  });

  test("US-004-AC6: the check goes red for a dependency added without a contract test", () => {
    const rows = dependencyRows();
    const deps = [...declaredDependencies(), { name: "left-pad", manifest: "package.json" }];
    expect(uncontractedDependencies(deps, rows, readIfExists)).toEqual([
      "package.json: left-pad is not listed in docs/TARGETS.md",
    ]);
    const badRows = [...rows, { name: "left-pad", manifest: "package.json", contractTest: "tests/contract/nope.spec.ts" }];
    expect(uncontractedDependencies(deps, badRows, readIfExists)).toEqual([
      "left-pad: contract test tests/contract/nope.spec.ts does not exist",
    ]);
    const unrelated = [...rows, { name: "left-pad", manifest: "package.json", contractTest: "tests/harness/fixtures.ts" }];
    expect(uncontractedDependencies(deps, unrelated, readIfExists)).toEqual([
      "left-pad: contract test tests/harness/fixtures.ts never mentions it",
    ]);
  });

  test("US-004-AC6: every browser or OS API listed has a contract test that exists", () => {
    const t = tableAfterHeading(read("docs/TARGETS.md"), "Browser and OS APIs");
    expect(t).toBeDefined();
    const col = t!.header.indexOf("Contract test");
    expect(t!.rows.length).toBeGreaterThan(0);
    for (const r of t!.rows) {
      for (const p of r[col].split(",").map((x) => x.trim().replace(/`/g, ""))) expect(existsSync(p), p).toBe(true);
    }
  });
});
