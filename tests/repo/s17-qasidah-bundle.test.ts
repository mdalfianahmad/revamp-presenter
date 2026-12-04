// Session 17, Alfian's request of 4 December 2026 (no PRD criterion): the Qasidah PDF ships in the
// installer's resources (orchestrator's decision: bundle it), is read by one host-only command, and
// is named in one place on each side; it is not copied into the web bundle (that would ship it twice).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { QASIDAH_PDF } from "../../src/qasidah/source";

const ROOT = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const NAME = "No PRD criterion: Alfian's request, 4 December 2026 — Qasidah";

describe(`${NAME} PDF bundled with the app`, () => {
  test(`${NAME}: tauri.conf.json bundle.resources ships the PDF at the path the app reads`, () => {
    const conf = JSON.parse(read("src-tauri/tauri.conf.json")) as { bundle: { resources: Record<string, string> } };
    expect(conf.bundle.resources[`../${QASIDAH_PDF.path}`]).toBe(QASIDAH_PDF.path);
  });

  test(`${NAME}: the native command names the same source and path, and only the host window is granted it`, () => {
    const rs = read("src-tauri/src/bundled_pdf.rs");
    expect(rs).toContain(`("${QASIDAH_PDF.source}", "${QASIDAH_PDF.path}")`);
    expect(read("src-tauri/build.rs")).toContain(`"bundled_pdf_read"`);
    const host = JSON.parse(read("src-tauri/capabilities/host.json")) as { permissions: string[] };
    const audience = JSON.parse(read("src-tauri/capabilities/audience.json")) as { permissions: string[] };
    expect(host.permissions).toContain("allow-bundled-pdf-read");
    expect(audience.permissions.filter((p) => p.includes("bundled"))).toEqual([]);
  });

  test(`${NAME}: the web bundle does not copy the PDF (only data/ is copied by vite.config.ts)`, () => {
    const vite = read("vite.config.ts");
    expect(vite).not.toMatch(/qasidah|\.pdf/i);
    expect(vite).toContain('resolve(root, "data")');
  });
});
