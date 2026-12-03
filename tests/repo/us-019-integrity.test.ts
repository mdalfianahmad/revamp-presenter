// US-019: the bundled Quran text is proven untouched (AC1) and nothing in the app writes it (AC6).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p));

/** `data/SHA256SUMS`: hash and path per line, as `sha256sum -c` reads it. */
function recorded(): { hash: string; path: string }[] {
  return read("data/SHA256SUMS")
    .toString("utf8")
    .split("\n")
    .filter((l) => l.length > 0)
    .map((l) => {
      const cut = l.indexOf("  ");
      return { hash: l.slice(0, cut), path: l.slice(cut + 2) };
    });
}

/** The Repo data files table in PRD.md: path and recorded SHA-256 (when the row gives one). */
function prdTable(): { path: string; hash: string | null }[] {
  const prd = read("PRD.md").toString("utf8");
  const start = prd.indexOf("**Repo data files");
  const rows = prd.slice(start).split("\n").slice(1);
  const out: { path: string; hash: string | null }[] = [];
  for (const row of rows) {
    if (!row.startsWith("|")) {
      if (out.length > 0) break;
      continue;
    }
    const cells = row.split("|").map((c) => c.trim());
    const paths = [...cells[1].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const hash = /^`([0-9a-f]{64})`$/.exec(cells[3] ?? "")?.[1] ?? null;
    for (const p of paths) if (p.startsWith("data/")) out.push({ path: p, hash });
  }
  return out;
}

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

describe("US-019 data integrity", () => {
  test("US-019-AC1: the SHA-256 of each Repo data file equals the value recorded in data/SHA256SUMS", () => {
    const sums = recorded();
    const table = prdTable();
    expect(table.map((r) => r.path).sort()).toEqual(
      ["data/TANZIL_NOTICE.txt", "data/en.sahih.txt", "data/quran-data.xml", "data/quran_tanzil_uthmani_saheeh_2026-12-03.csv"],
    );
    for (const row of table) {
      const entry = sums.find((s) => s.path === row.path);
      expect(entry, `${row.path} is recorded in data/SHA256SUMS`).toBeDefined();
      expect(sha256(read(row.path)), row.path).toBe(entry!.hash);
      // Where the PRD table also records the value, it is the same one.
      if (row.hash) expect(entry!.hash, `${row.path} in PRD.md`).toBe(row.hash);
    }
    // The logo rows of the same table are recorded there too.
    for (const s of sums) expect(sha256(read(s.path)), s.path).toBe(s.hash);
  });

  test("US-019-AC1: the check fails for a changed byte", () => {
    const bytes = Buffer.from(read("data/TANZIL_NOTICE.txt"));
    const entry = recorded().find((s) => s.path === "data/TANZIL_NOTICE.txt")!;
    bytes[0] ^= 1;
    expect(sha256(bytes)).not.toBe(entry.hash);
  });
});

function sourceFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "target" || name === "gen" || name === "node_modules") continue;
      out.push(...sourceFiles(p, exts));
    } else if (exts.some((e) => name.endsWith(e))) out.push(p);
  }
  return out;
}

const DATA_NAMES = ["quran_tanzil_uthmani_saheeh", "en.sahih", "quran-data.xml", "TANZIL_NOTICE", "SHA256SUMS"];

describe("US-019-AC6 no code path writes the data files", () => {
  test("US-019-AC6: only src/quran/files.ts names a data file in src/, and only to read it; the Rust side never names one", () => {
    const named: string[] = [];
    for (const file of sourceFiles(resolve(ROOT, "src"), [".ts", ".tsx"])) {
      const text = readFileSync(file, "utf8");
      if (DATA_NAMES.some((n) => text.includes(n)) || text.includes('"data/') || text.includes("'data/") || text.includes("`data/")) {
        named.push(relative(ROOT, file));
      }
    }
    expect(named).toEqual(["src/quran/files.ts"]);
    for (const file of sourceFiles(resolve(ROOT, "src-tauri"), [".rs"])) {
      const text = readFileSync(file, "utf8");
      expect(DATA_NAMES.filter((n) => text.includes(n)), relative(ROOT, file)).toEqual([]);
    }
  });

  test("US-019-AC6: the bridge reads bundled files and has no method that writes one", () => {
    const bridge = readFileSync(resolve(ROOT, "src/platform/bridge.ts"), "utf8");
    expect(bridge).toContain("readBundled(path: string): Promise<Uint8Array>;");
    const methods = [...bridge.matchAll(/^\s{2}(\w+)\(/gm)].map((m) => m[1]);
    expect(methods.filter((m) => /bundle/i.test(m))).toEqual(["readBundled"]);
    // The memory and Tauri implementations of `readBundled` only fetch or look up; no write call.
    for (const p of ["src/platform/memory.ts", "src/platform/tauri.ts", "src/platform/bundled.ts"]) {
      const text = readFileSync(resolve(ROOT, p), "utf8");
      const at = text.indexOf("readBundled: ");
      if (at === -1) continue;
      const body = text.slice(at, text.indexOf("\n    },", at) === -1 ? at + 400 : text.indexOf("\n    },", at));
      expect(body, p).not.toMatch(/write|put|save|invoke/i);
    }
  });

  test("US-019-AC6: the build copies the data files into the bundle and never writes under data/", () => {
    const vite = readFileSync(resolve(ROOT, "vite.config.ts"), "utf8");
    expect(vite).toMatch(/emitFile/);
    expect(vite).not.toMatch(/writeFile|appendFile|rmSync|unlink|renameSync|copyFileSync/);
  });
});
