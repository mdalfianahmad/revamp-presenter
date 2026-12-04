// Session 20, Alfian's request of 5 December 2026 (no PRD criterion): "also possible if i can do it
// remotely through a 'software update'". A new bundled qasidah ships as a NEW master PDF file that
// replaces the bundled one in a release (docs/QASIDAH.md). `scripts/switch-qasidah-pdf.mjs` points
// every file that names the bundled PDF at the new file in one command. This test keeps its list
// complete and runs it on a copy of those files (the real repository is never changed).
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { QASIDAH_PDF } from "../../src/qasidah/source";
// @ts-expect-error -- a plain Node script without type declarations
import { NAMED_IN } from "../../scripts/switch-qasidah-pdf.mjs";

const ROOT = join(__dirname, "../..");
const SCRIPT = join(ROOT, "scripts/switch-qasidah-pdf.mjs");
const NAME = "No PRD criterion: Alfian's request, 5 December 2026: new bundled qasidahs by software update";
const OLD = QASIDAH_PDF.path.split("/").pop()!;
const NEW = "Mawlid_Recharge_Revamp_MASTER_2027.pdf";
/** Files that name the bundled PDF and are regenerated or are history, not switched by the script. */
const NOT_SWITCHED = ["NOTES.md", "src/qasidah/qasidah-index.json", "assets/qasidah/SHA256SUMS"];

let tmp: string | null = null;
afterEach(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = null;
});

/** A temporary root holding a copy of every file the script switches, and `assets/qasidah/`. */
function copyRoot(newBytes: Uint8Array | null): string {
  tmp = mkdtempSync(join(tmpdir(), "s20-switch-"));
  for (const f of NAMED_IN as string[]) {
    mkdirSync(dirname(join(tmp, f)), { recursive: true });
    cpSync(join(ROOT, f), join(tmp, f));
  }
  mkdirSync(join(tmp, "assets/qasidah"), { recursive: true });
  if (newBytes) writeFileSync(join(tmp, "assets/qasidah", NEW), newBytes);
  return tmp;
}

const run = (root: string, ...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args, "--root", root], { encoding: "utf8" });

describe(`${NAME}`, () => {
  test(`${NAME}: every tracked file that names the bundled PDF is switched by the script (or is regenerated, docs or history)`, () => {
    const tracked = execFileSync("git", ["grep", "-l", "--fixed-strings", OLD, "--", ".", ":!docs", ":!tests/contract/dist"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter(Boolean)
      .filter((f) => !NOT_SWITCHED.includes(f));
    expect([...tracked].sort()).toEqual([...(NAMED_IN as string[])].sort());
    expect(NAMED_IN).toContain("src/qasidah/source.ts");
    expect(NAMED_IN).toContain("src-tauri/tauri.conf.json");
  });

  test(`${NAME}: the script points every listed file at the new PDF and leaves the old name nowhere in them`, () => {
    const root = copyRoot(new TextEncoder().encode("%PDF-1.7 a new master"));
    const r = run(root, NEW);
    expect(r.status, r.stderr).toBe(0);
    for (const f of NAMED_IN as string[]) {
      const text = readFileSync(join(root, f), "utf8");
      expect(text, f).not.toContain(OLD);
      expect(text, f).toContain(NEW);
    }
    const conf = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8")) as { bundle: { resources: Record<string, string> } };
    expect(conf.bundle.resources[`../assets/qasidah/${NEW}`]).toBe(`assets/qasidah/${NEW}`);
    expect(readFileSync(join(root, "src/qasidah/source.ts"), "utf8")).toContain(`path: "assets/qasidah/${NEW}"`);
    // The repository itself is untouched.
    expect(readFileSync(join(ROOT, "src/qasidah/source.ts"), "utf8")).toContain(OLD);
  });

  test(`${NAME}: the script refuses, changing nothing, when the new file is missing, is not a PDF, is the same file, or is not a plain file name`, () => {
    const cases: Array<{ bytes: Uint8Array | null; arg: string }> = [
      { bytes: null, arg: NEW },
      { bytes: new TextEncoder().encode("GIF89a"), arg: NEW },
      { bytes: new TextEncoder().encode("%PDF-1.7"), arg: OLD },
      { bytes: new TextEncoder().encode("%PDF-1.7"), arg: `../${NEW}` },
      { bytes: new TextEncoder().encode("%PDF-1.7"), arg: `${NEW.replace(".pdf", ".txt")}` },
    ];
    for (const c of cases) {
      const root = copyRoot(c.bytes);
      const before = (NAMED_IN as string[]).map((f) => readFileSync(join(root, f), "utf8"));
      const r = run(root, c.arg);
      expect(r.status, c.arg).not.toBe(0);
      expect(r.stderr.length, c.arg).toBeGreaterThan(0);
      expect((NAMED_IN as string[]).map((f) => readFileSync(join(root, f), "utf8")), c.arg).toEqual(before);
      rmSync(root, { recursive: true, force: true });
      tmp = null;
    }
  });

  test(`${NAME}: docs/QASIDAH.md installs pypdf in a virtual environment (with the Windows commands) and step 4 runs every suite its expected-failure list names`, () => {
    const doc = readFileSync(join(ROOT, "docs/QASIDAH.md"), "utf8");
    const step = (n: number) => doc.slice(doc.indexOf(`### Step ${n}.`), doc.indexOf(`### Step ${n + 1}.`));
    const s3 = step(3);
    expect(s3).toContain("python3 -m venv .venv");
    expect(s3).toContain(". .venv/bin/activate");
    expect(s3).toContain("pip install pypdf==");
    expect(s3).toContain("py -m venv .venv");
    expect(s3).toContain(".venv\\Scripts\\activate");
    expect(s3).not.toContain("pip install --user");
    // Step 5 commits with `git add -A`: the virtual environment must never be committed.
    expect(readFileSync(join(ROOT, ".gitignore"), "utf8").split("\n")).toContain(".venv/");
    const s4 = step(4);
    for (const cmd of ["npm test", "npm run build", "npx playwright test", "cargo test --workspace"]) expect(s4, cmd).toContain(cmd);
    // The suites the expected-failure list names are the ones step 4 runs.
    expect(s4).toContain("tests/browser/s17-qasidah.spec.ts");
    expect(s4).toContain("src-tauri/src/bundled_pdf.rs");
  });
});
