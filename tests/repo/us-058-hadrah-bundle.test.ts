// US-058-AC3 (Alfian, 30 December 2026: "Bundle Hadrah PDF"): the Hadrah PDF ships in the installer's
// resources, byte for byte, and is named the same on both sides of the bridge.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { PACKAGED_PDFS } from "../../src/pdf/packaged";

const ROOT = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("US-058 the PDFs packed with the app", () => {
  test("US-058-AC3: every packed PDF is in the installer's resources and in the native list, under the same name and path", () => {
    const { resources } = (JSON.parse(read("src-tauri/tauri.conf.json")) as { bundle: { resources: Record<string, string> } }).bundle;
    const rs = read("src-tauri/src/bundled_pdf.rs");
    expect(Object.keys(PACKAGED_PDFS)).toContain("hadrah-basaudan");
    for (const [source, path] of Object.entries(PACKAGED_PDFS)) {
      expect(resources[`../${path}`], source).toBe(path);
      expect(rs, source).toContain(`("${source}", "${path}")`);
    }
    expect(Object.keys(resources).filter((k) => k.endsWith(".pdf"))).toHaveLength(Object.keys(PACKAGED_PDFS).length);
  });

  test("US-058-AC3: the Hadrah PDF is the file Alfian gave (sha256 beside it)", () => {
    const path = PACKAGED_PDFS["hadrah-basaudan"];
    const sha = createHash("sha256").update(readFileSync(join(ROOT, path))).digest("hex");
    expect(read("assets/hadrah/SHA256SUMS")).toBe(`${sha}  ${path.split("/").pop()}\n`);
  });
});
